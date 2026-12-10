// A check without a framework: Node strips the types and runs these files
// directly (`npm test`). Nothing in the page imports them.
let failed = 0

export function eq(got: unknown, want: unknown, what: string) {
  const [a, b] = [JSON.stringify(got), JSON.stringify(want)]
  if (a !== b) {
    failed++
    console.error(`✗ ${what}\n    got  ${a}\n    want ${b}`)
  }
}

export function done(name: string) {
  if (failed) {
    console.error(`${name}: ${failed} failed`)
    process.exit(1)
  }
  console.log(`${name}: ok`)
}
