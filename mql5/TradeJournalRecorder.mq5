//+------------------------------------------------------------------+
//|                                             TradeJournalRecorder.mq5   |
//|                        Companion Expert Advisor for Trade Journal     |
//+------------------------------------------------------------------+
//| Records the two things the terminal's history cannot give the     |
//| journal after the fact:                                           |
//|                                                                   |
//|   1. Exact costs. Commission, swap and fee live on deals and are  |
//|      not exposed by the MCP history tools, so imported trades      |
//|      otherwise carry gross profit only.                           |
//|   2. MAE / MFE. Maximum adverse and favourable excursion exist     |
//|      only while a position is open. Nothing can reconstruct them   |
//|      from closed history.                                          |
//|                                                                   |
//| This EA places no orders and modifies nothing. It only observes.  |
//|                                                                   |
//| Output is one JSON object per line appended to                     |
//|   <Terminal Common>\Files\TradeJournal\costs.jsonl                      |
//| which Trade Journal reads on its next sync. Writing to a file rather    |
//| than calling the app over HTTP avoids two things that would        |
//| otherwise need manual setup on every machine: whitelisting a URL   |
//| under Tools > Options > Expert Advisors, and somehow telling the   |
//| EA which port the app picked this launch.                          |
//+------------------------------------------------------------------+
#property copyright "Trade Journal"
#property version   "1.00"
#property strict
#property description "Records exact trade costs and MAE/MFE for the Trade Journal journal. Places no orders."

input string OutputFolder = "TradeJournal";          // Subfolder under the common Files directory
input bool   VerboseLog   = false;              // Print each recorded close to the Experts log

//--- Excursion tracking for positions currently open.
ulong  g_ticket[];      // position ticket
double g_open[];        // entry price
double g_adverse[];     // worst distance against the position, in price
double g_favourable[];  // best distance in favour, in price

//+------------------------------------------------------------------+
string OutputPath()
  {
   return OutputFolder + "\\costs.jsonl";
  }

//+------------------------------------------------------------------+
int IndexOfTicket(const ulong ticket)
  {
   for(int i = 0; i < ArraySize(g_ticket); i++)
      if(g_ticket[i] == ticket)
         return i;
   return -1;
  }

//+------------------------------------------------------------------+
void RemoveAt(const int index)
  {
   int last = ArraySize(g_ticket) - 1;
   if(index < 0 || last < 0)
      return;

   g_ticket[index]     = g_ticket[last];
   g_open[index]       = g_open[last];
   g_adverse[index]    = g_adverse[last];
   g_favourable[index] = g_favourable[last];

   ArrayResize(g_ticket, last);
   ArrayResize(g_open, last);
   ArrayResize(g_adverse, last);
   ArrayResize(g_favourable, last);
  }

//+------------------------------------------------------------------+
int OnInit()
  {
   ArrayResize(g_ticket, 0);
   ArrayResize(g_open, 0);
   ArrayResize(g_adverse, 0);
   ArrayResize(g_favourable, 0);

   PrintFormat("Trade Journal journal recorder active. Writing to Common\\Files\\%s",
               OutputPath());
   return INIT_SUCCEEDED;
  }

//+------------------------------------------------------------------+
//| Excursions can only be measured while the position is open, so    |
//| this runs on every tick for every open position - including ones  |
//| this EA did not open.                                             |
//+------------------------------------------------------------------+
void OnTick()
  {
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0)
         continue;

      double open    = PositionGetDouble(POSITION_PRICE_OPEN);
      double current = PositionGetDouble(POSITION_PRICE_CURRENT);
      long   type    = PositionGetInteger(POSITION_TYPE);

      double favourable = (type == POSITION_TYPE_BUY)
                          ? current - open
                          : open - current;
      double adverse = -favourable;

      if(favourable < 0.0) favourable = 0.0;
      if(adverse < 0.0)    adverse = 0.0;

      int index = IndexOfTicket(ticket);
      if(index < 0)
        {
         index = ArraySize(g_ticket);
         ArrayResize(g_ticket, index + 1);
         ArrayResize(g_open, index + 1);
         ArrayResize(g_adverse, index + 1);
         ArrayResize(g_favourable, index + 1);

         g_ticket[index]     = ticket;
         g_open[index]       = open;
         g_adverse[index]    = adverse;
         g_favourable[index] = favourable;
         continue;
        }

      if(adverse > g_adverse[index])
         g_adverse[index] = adverse;
      if(favourable > g_favourable[index])
         g_favourable[index] = favourable;
     }
  }

//+------------------------------------------------------------------+
//| Appends one JSON line. Opening per write keeps the file readable  |
//| by the app at any moment and survives a terminal crash without    |
//| losing earlier lines.                                             |
//+------------------------------------------------------------------+
void AppendLine(const string line)
  {
   int handle = FileOpen(OutputPath(),
                         FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI | FILE_COMMON);
   if(handle == INVALID_HANDLE)
     {
      PrintFormat("Trade Journal: could not open %s (error %d)", OutputPath(), GetLastError());
      return;
     }

   FileSeek(handle, 0, SEEK_END);
   FileWriteString(handle, line + "\r\n");
   FileClose(handle);
  }

//+------------------------------------------------------------------+
//| A position is finished when the terminal can no longer select it. |
//| Partial closes therefore do not emit a record until the last one. |
//+------------------------------------------------------------------+
void RecordClosedPosition(const long positionId)
  {
   if(!HistorySelectByPosition(positionId))
      return;

   double commission = 0.0;
   double swap       = 0.0;
   double fee        = 0.0;
   double profit     = 0.0;
   string symbol     = "";
   datetime closedAt = 0;

   int deals = HistoryDealsTotal();
   for(int i = 0; i < deals; i++)
     {
      ulong deal = HistoryDealGetTicket(i);
      if(deal == 0)
         continue;

      commission += HistoryDealGetDouble(deal, DEAL_COMMISSION);
      swap       += HistoryDealGetDouble(deal, DEAL_SWAP);
      fee        += HistoryDealGetDouble(deal, DEAL_FEE);
      profit     += HistoryDealGetDouble(deal, DEAL_PROFIT);

      if(symbol == "")
         symbol = HistoryDealGetString(deal, DEAL_SYMBOL);

      datetime dealTime = (datetime)HistoryDealGetInteger(deal, DEAL_TIME);
      if(dealTime > closedAt)
         closedAt = dealTime;
     }

   int index = IndexOfTicket((ulong)positionId);
   double adverse    = (index >= 0) ? g_adverse[index] : 0.0;
   double favourable = (index >= 0) ? g_favourable[index] : 0.0;
   bool   tracked    = (index >= 0);

   // Prices are written at full precision; Trade Journal converts the excursions
   // into R using the stop that was in force at entry.
   string line = StringFormat(
                    "{\"positionId\":%I64d,\"symbol\":\"%s\",\"closedAt\":\"%s\",\"commission\":%.4f,\"swap\":%.4f,\"fee\":%.4f,\"grossProfit\":%.4f,\"adversePrice\":%.8f,\"favourablePrice\":%.8f,\"excursionTracked\":%s}",
                    positionId,
                    symbol,
                    TimeToString(closedAt, TIME_DATE | TIME_SECONDS),
                    commission,
                    swap,
                    fee,
                    profit,
                    adverse,
                    favourable,
                    tracked ? "true" : "false");

   AppendLine(line);

   if(VerboseLog)
      PrintFormat("Trade Journal recorded position %I64d: costs %.2f, MAE %.5f, MFE %.5f",
                  positionId, commission + swap + fee, adverse, favourable);

   if(index >= 0)
      RemoveAt(index);
  }

//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans,
                        const MqlTradeRequest &request,
                        const MqlTradeResult &result)
  {
   if(trans.type != TRADE_TRANSACTION_DEAL_ADD)
      return;

   if(!HistoryDealSelect(trans.deal))
      return;

   ENUM_DEAL_ENTRY entry =
      (ENUM_DEAL_ENTRY)HistoryDealGetInteger(trans.deal, DEAL_ENTRY);

   if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY)
      return;

   long positionId = HistoryDealGetInteger(trans.deal, DEAL_POSITION_ID);
   if(positionId == 0)
      return;

   // Still selectable means this was a partial close; wait for the rest.
   if(PositionSelectByTicket((ulong)positionId))
      return;

   RecordClosedPosition(positionId);
  }
//+------------------------------------------------------------------+
