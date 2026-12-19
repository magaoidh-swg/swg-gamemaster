/**
 * Where a reward with a choice may go from where it stands (#402): the whole of its states, as a table, with no I/O.
 * reward-choice.ts moves a choice only through `nextState`, and writes the move in one store step that fails when the
 * record changed since it was read: two moves that overlap cannot both start from the same state.
 *
 *   (none) --due--> waiting --offer--> open --close--> closed
 *   waiting, open, closed --offer--> open        (the window opened again)
 *   open --unoffer--> waiting                     (the window could not be opened)
 *   waiting, open, closed --claim--> paying       (a pick: one claim only; every later one is refused)
 *   paying --mark--> paying                       (its try marked sent, just before the grant goes, #392)
 *   paying --release--> waiting                   (the game confirmed nothing was given: the promise still holds)
 *   paying --pay--> answered                      (the game gave it: never paid again)
 *   waiting, open, closed --lapse--> lapsed       (not picked in time)
 *
 * answered and lapsed are final: no move leaves them.
 */

export type ChoiceState = "waiting" | "open" | "closed" | "paying" | "answered" | "lapsed";
export type ChoiceMove = "due" | "offer" | "unoffer" | "close" | "claim" | "mark" | "release" | "pay" | "lapse";

const UNSETTLED = ["waiting", "open", "closed"] as const;

/** Each move: the states it may start from (`none`: the choice is not due yet), and the state it ends in. */
export const CHOICE_MOVES: Readonly<Record<ChoiceMove, { from: ReadonlyArray<ChoiceState | "none">; to: ChoiceState }>> = {
  due: { from: ["none"], to: "waiting" },
  offer: { from: UNSETTLED, to: "open" },
  unoffer: { from: ["open"], to: "waiting" },
  close: { from: UNSETTLED, to: "closed" },
  claim: { from: UNSETTLED, to: "paying" },
  mark: { from: ["paying"], to: "paying" },
  release: { from: ["paying"], to: "waiting" },
  pay: { from: ["paying"], to: "answered" },
  lapse: { from: UNSETTLED, to: "lapsed" },
};

/** The state a move leads to from `state`; undefined when that move is not allowed from there. */
export function nextState(state: ChoiceState | undefined, move: ChoiceMove): ChoiceState | undefined {
  const m = CHOICE_MOVES[move];
  return m.from.includes(state ?? "none") ? m.to : undefined;
}

/** Final: paid (or sent) once, or lapsed. */
export const isSettled = (state: ChoiceState | undefined): boolean => state === "answered" || state === "lapsed";

/** Due and not final: a choice the player still has to make, or one being paid now. */
export const isPending = (state: ChoiceState | undefined): boolean => state !== undefined && !isSettled(state);
