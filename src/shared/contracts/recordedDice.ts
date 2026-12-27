import { record } from './rollPresentation';
import type { RecordedDieAppearance } from '../sdk/roll-presentation';

export interface RecordedDie { rollIndex: number; dieIndex: number; faces: number; value: number }
const supportedFaces = new Set([2, 4, 6, 8, 10, 12, 20, 100]);
const maxTraversalNodes = 1000;
const maxNestingDepth = 16;

/** Bounded recorded-data traversal only. Does not parse formulas or evaluate dice. */
export function readRecordedDice(rolls: unknown): RecordedDie[] | null {
    if (!Array.isArray(rolls) || !rolls.length || rolls.length > 10) return null;
    const dice: RecordedDie[] = [];
    const ancestors = new Set<object>();
    let nodes = 0;
    let physicalCount = 0;
    let rollIndex = 0;
    let dieIndex = 0;

    function enter(value: unknown, depth: number): Record<string, unknown> | null {
        const node = record(value);
        if (!node || ++nodes > maxTraversalNodes || depth > maxNestingDepth || ancestors.has(node)) return null;
        ancestors.add(node);
        return node;
    }

    function visitRoll(value: unknown, depth: number): boolean {
        const roll = enter(value, depth);
        if (!roll) return false;
        try {
            if (roll.evaluated !== true || !Array.isArray(roll.terms) || roll.terms.length > 100) return false;
            // Serialized Roll.dice is retained _dice, not the runtime getter's aggregate of all terms.
            if (roll.dice !== undefined) {
                if (!Array.isArray(roll.dice) || roll.dice.length > 100
                    || !roll.dice.every(die => record(die)?.class === 'Die' && visitTerm(die, depth))) return false;
            }
            return roll.terms.every(term => visitTerm(term, depth));
        } finally {
            ancestors.delete(roll);
        }
    }

    function visitTerm(value: unknown, depth: number): boolean {
        const term = enter(value, depth);
        if (!term) return false;
        try {
            if (term.evaluated === false) return false;
            if (term.class === 'NumericTerm' || term.class === 'OperatorTerm') return true;
            if (term.class === 'ParentheticalTerm') {
                return term.evaluated === true && typeof term.term === 'string' && visitRoll(term.roll, depth + 1);
            }
            if (term.class === 'PoolTerm' || term.class === 'DicePool'
                || term.class === 'FunctionTerm' || term.class === 'MathTerm') {
                if (term.evaluated !== true || !Array.isArray(term.rolls) || !term.rolls.length
                    || term.rolls.length > 100 || !Array.isArray(term.terms)
                    || term.terms.length !== term.rolls.length || !term.terms.every(term => typeof term === 'string')) return false;
                return term.rolls.every(roll => visitRoll(roll, depth + 1));
            }
            if (term.class !== 'Die' || !supportedFaces.has(term.faces as number)
                || !Array.isArray(term.results) || !term.results.length || term.results.length > 24) return false;
            for (const rawResult of term.results) {
                if (++nodes > maxTraversalNodes) return false;
                const result = record(rawResult)?.result;
                if (typeof result !== 'number' || !Number.isInteger(result) || result < 1
                    || result > (term.faces as number)) return false;
                physicalCount += term.faces === 100 ? 2 : 1;
                if (physicalCount > 24) return false;
                dice.push({ rollIndex, dieIndex: dieIndex++, faces: term.faces as number, value: result });
            }
            return true;
        } finally {
            ancestors.delete(term);
        }
    }


    for (const roll of rolls) {
        dieIndex = 0;
        if (!visitRoll(roll, 0)) return null;
        rollIndex++;
    }
    return dice;
}

export function validDiceReferences(appearance: readonly RecordedDieAppearance[], dice: readonly RecordedDie[]): boolean {
    return appearance.every(entry => dice.some(die => die.rollIndex === entry.rollIndex
        && die.dieIndex === entry.dieIndex && die.faces === 10));
}
