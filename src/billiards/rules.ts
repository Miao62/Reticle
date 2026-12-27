// Local house rules. A rack can also be used for a solo clearance. All
// decisions use the target at the START of a stroke, including an early 8.
export type Group = 'solid' | 'stripe'
export type Goal = Group | 'open' | 'eight'
export type Mode = 'solo' | 'duel' | 'drill'
export type Result = 'won' | 'lost' | 'playing'
export const groupOf = (n: number): Group => (n < 8 ? 'solid' : 'stripe')
export const other = (g: Group): Group => (g === 'solid' ? 'stripe' : 'solid')
export const goalName = { solid: '全色', stripe: '花色', open: '开放球台', eight: '黑八' }
export const legal = (g: Goal, n: number) =>
  n > 0 && (g === 'eight' ? n === 8 : n !== 8 && (g === 'open' || groupOf(n) === g))
export type RecordOfShot = {
  goal: Goal
  opening: boolean
  first: number[]
  bank: boolean
  potted: number[]
}
export function judge(mode: Mode, stroke: RecordOfShot) {
  const { goal, opening, first, bank, potted } = stroke
  const objects = potted.filter((n) => n !== 0 && n !== 8)
  const eight = potted.includes(8)
  let foul = ''
  if (potted.includes(0)) foul = '白球落袋'
  else if (first.length === 0) foul = '未击中目标球'
  else if (!first.some((n) => legal(goal, n))) foul = '先碰错球'
  else if (!bank && !objects.length && !eight) foul = '碰球后未碰库或进球'
  const respot = eight && opening
  const result: Result = !eight || respot ? 'playing' : goal === 'eight' && !foul ? 'won' : 'lost'
  const assign =
    mode === 'duel' && goal === 'open' && !foul && objects.length ? groupOf(objects[0]) : undefined
  const keep = !foul && objects.some((n) => legal(goal, n))
  return { objects, assign, foul, keep, respot, result }
}
