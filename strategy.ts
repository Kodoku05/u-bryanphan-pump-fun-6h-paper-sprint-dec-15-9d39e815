import type { Bot, OrderInput } from './vendor/makefun-bot.ts'

export const params = {
  breadth: 5, minimum: 1, maximum: 55, maxAge: 180, dip: 4,
  share: 0.36, step: 0, harvest: 2, trail: 0.27, stall: 100,
  stop: 0.27, dominance: 0.6, slip: 1600, addFlow: 0,
}

type Print = { user: string, amount: number }
function tape() {
  return {
    prints: [] as Print[], reserve: 0, peak: 0, latest: 0, creatorSale: -Infinity,
    opened: 0, best: 0, improved: 0, rung: 0, next: 0, probe: false,
    trimmed: false, exiting: false, qualified: false,
  }
}

function pressure(prints: Print[]) {
  const wallets = new Map<string, number>()
  let inflow = 0, outflow = 0, largest = 0
  for (const trade of prints) {
    if (trade.amount < 0) outflow -= trade.amount
    else {
      inflow += trade.amount
      const total = (wallets.get(trade.user) ?? 0) + trade.amount
      wallets.set(trade.user, total)
      largest = Math.max(largest, total)
    }
  }
  return { breadth: wallets.size, inflow, outflow, largest }
}

const sol = 1e9
export function strategy(overrides: Partial<typeof params> = {}): Bot {
  const config = { ...params, ...overrides }
  const markets = new Map<string, ReturnType<typeof tape>>()
  const completed = new Set<string>()
  let start = -1, high = 10
  return { onBatch(state, batch) {
    const { slot } = batch
    if (start < 0) start = slot
    const active = new Set<string>()
    for (const event of batch.events) {
      if (event.event !== 'TradeEvent') continue
      const { mint, user } = event
      let market = markets.get(mint)
      if (!market) markets.set(mint, market = tape())
      if (market.latest !== slot) market.prints.length = 0
      market.latest = slot
      market.reserve = Number(event.real_quote_reserves) / sol
      market.peak = Math.max(market.peak, market.reserve)
      if (!event.is_buy && event.creator === user) market.creatorSale = slot
      const amount = Number(event.quote_amount) / sol * (event.is_buy ? 1 : -1)
      market.prints.push({ user, amount })
      if (market.prints.length > 128) market.prints.shift()
      active.add(mint)
    }
    for (const fill of batch.fills) {
      if (fill.status !== 'filled') continue
      const market = markets.get(fill.mint)!
      if (fill.side === 'buy') {
        if (!market.opened) {
          market.opened = market.improved = fill.slot
          market.best = 0
          market.trimmed = market.exiting = false
        }
        if (Number(fill.quote_lamports) >= 1e7) market.qualified = true
      } else if (!state.positions.has(fill.mint)) {
        if (market.qualified) completed.add(fill.mint)
        market.opened = 0
        market.next = market.probe ? slot : Infinity
      } else market.trimmed = true
    }
    const busy = new Set<string>()
    for (const pending of state.pending.values()) busy.add(pending.order.mint)
    const orders: OrderInput[] = []
    let equity = Number(state.cash) / sol
    for (const [mint, holding] of state.positions) {
      const curve = state.curves.get(mint)!
      const market = markets.get(mint)!
      const tokens = Number(holding.token_amount)
      const raw = Number(curve.virtual_quote_reserves) * tokens / (tokens + Number(curve.virtual_token_reserves))
      const value = Math.min(raw, Number(curve.real_quote_reserves)) * 0.9875
      equity += value / sol
      const multiple = value / Number(holding.cost_lamports)
      const price = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves)
      if (price > market.best) {
        market.best = price
        market.improved = slot
      }
      if (busy.has(mint)) continue
      if (market.probe || multiple < 1 - config.stop || price < market.best * (1 - config.trail)
          || slot - market.improved > config.stall || market.creatorSale >= market.opened) market.exiting = true
      if (market.exiting || (!market.trimmed && multiple >= config.harvest)) {
        orders.push({ side: 'sell', mint, token_amount: market.exiting ? holding.token_amount : holding.token_amount / 2n, max_slippage_bps: 10000 })
        busy.add(mint)
      }
    }
    high = Math.max(high, equity)
    let cash = Number(state.freeCashLamports()) / sol - high * 0.56 - 0.01
    let rooms = state.hello.caps.max_open_positions - state.committedPositionCount()
    const behind = completed.size < Math.min(22, 2 + Math.floor((slot - start) / 1500))
    for (const mint of active) {
      const holding = state.positions.get(mint)
      const market = markets.get(mint)!
      if (busy.has(mint) || (!holding && !rooms) || slot < market.next) continue
      const limit = Number(state.maxBuyLamports(mint) - 1n) / sol
      if (limit < 0.01 || cash < 0.011) continue
      const { prints, reserve } = market
      const { inflow, outflow, breadth, largest } = pressure(prints)
      const age = slot - (state.curves.get(mint)!.created_slot ?? slot)
      const draw = market.peak - reserve
      const signal = draw >= config.dip && largest <= config.dominance * inflow
      const strong = (holding ? inflow - outflow >= config.addFlow
        : reserve >= config.minimum && reserve <= config.maximum && breadth >= config.breadth
          && age <= config.maxAge && slot > market.creatorSale && signal)
        && prints.at(-1)!.amount > 0
      if (holding && (!strong || market.trimmed || reserve < market.rung + config.step)) continue
      if (!strong && (!behind || completed.has(mint))) continue
      const target = strong ? equity * config.share * Math.min(1, Math.max(0, (equity / high - 0.58) * 4)) : 0.011
      const spend = Math.min(cash, limit, target - Number(holding?.cost_lamports ?? 0n) / sol)
      if (spend < 0.01) continue
      orders.push({ side: 'buy', mint, quote_lamports: Math.floor(spend * sol), max_slippage_bps: config.slip })
      market.probe = !strong
      market.rung = reserve
      cash -= spend + 0.000105
      if (!holding) rooms--
    }
    return orders
  } }
}
