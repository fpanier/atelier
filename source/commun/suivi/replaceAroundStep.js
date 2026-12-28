import { AddNodeMarkStep, RemoveNodeMarkStep, replaceStep } from "prosemirror-transform";
import { trackAddNodeMarkStep } from "./addNodeMarkStep.js";
import { markChange, ownChanges } from "./attrStep.js";
import { rebasePos } from "./rebasePos.js";
import { suggestRemoveNodeMarkStep } from "./removeNodeMarkStep.js";
import { suggestReplaceStep } from "./replaceStep.js";
import { getSuggestionMarks } from "./utils.js";
import { applySuggestionsToRange } from "./commands.js";
/**
 * This detects and handles changes from `setNodeMarkup` so that these are tracked as a modification
 * instead of a deletion + insertion
 * (https://github.com/handlewithcarecollective/prosemirror-suggest-changes/issues/7)
 */ function suggestSetNodeMarkup(trackedTransaction, state, doc, step, prevSteps, suggestionId) {
    if (step.insert === 1 && step.slice.size === 2 && step.gapTo === step.to - 1 && step.gapFrom === step.from + 1 && step.structure) {
        const { modification } = getSuggestionMarks(state.schema);
        const newNode = step.slice.content.firstChild;
        let from = rebasePos(step.from, prevSteps, trackedTransaction.steps);
        let oldNode = trackedTransaction.doc.resolve(from).nodeAfter;
        if (!newNode || !oldNode) {
            throw new Error("Failed to apply modifications to node: unexpected ReplaceAroundStep as oldNode / newNode is null");
        }
        const addedMarks = newNode.marks.filter((m)=>!oldNode?.marks.some((m2)=>m2.eq(m)));
        addedMarks.forEach((mark)=>{
            if (mark.type === modification) {
                return;
            }
            trackAddNodeMarkStep(trackedTransaction, state, doc, new AddNodeMarkStep(step.from, mark), prevSteps, suggestionId);
        });
        from = rebasePos(step.from, prevSteps, trackedTransaction.steps);
        oldNode = trackedTransaction.doc.resolve(step.from).nodeAfter;
        if (!oldNode) {
            throw new Error("Failed to apply modifications to node: unexpected ReplaceAroundStep as oldNode is null");
        }
        const removedMarks = oldNode.marks.filter((m)=>!newNode.marks.some((m2)=>m2.eq(m)));
        removedMarks.forEach((mark)=>{
            if (mark.type === modification) {
                return;
            }
            suggestRemoveNodeMarkStep(trackedTransaction, state, doc, new RemoveNodeMarkStep(step.from, mark), prevSteps, suggestionId);
        });
        // Adapté : type et attributs changent en une fois, avec les valeurs d'origine du bloc.
        const rebasedPos = rebasePos(step.from, prevSteps, trackedTransaction.steps);
        const node = trackedTransaction.doc.nodeAt(rebasedPos);
        if (!node) {
            throw new Error("Failed to apply modifications to node: no node found");
        }
        if (node.type === newNode.type && Object.keys(newNode.attrs).every((name)=>newNode.attrs[name] === node.attrs[name])) return true;
        let marks = markChange(node.marks, modification, {
            id: suggestionId,
            type: "nodeType",
            previousValue: node.type.name,
            newValue: newNode.type.name
        });
        for (const attrName of new Set([...Object.keys(newNode.attrs), ...Object.keys(node.attrs)])){
            if (newNode.attrs[attrName] !== node.attrs[attrName]) {
                marks = markChange(marks, modification, {
                    id: suggestionId,
                    type: "attr",
                    attrName,
                    previousValue: node.attrs[attrName],
                    newValue: newNode.attrs[attrName]
                });
            }
        }
        // Un attribut que le type d'origine ne connaît pas n'a pas de valeur à rétablir.
        const origin = marks.find((mark)=>mark.type === modification && mark.attrs["type"] === "nodeType")?.attrs["previousValue"];
        const known = (origin ? state.schema.nodes[origin] : newNode.type).spec.attrs ?? {};
        marks = marks.filter((mark)=>mark.type !== modification || mark.attrs["type"] !== "attr" || mark.attrs["attrName"] in known);
        trackedTransaction.setNodeMarkup(rebasedPos, newNode.type, newNode.attrs, ownChanges(marks, modification, suggestionId));
        return true;
    }
    return false;
}
/**
 * Transform a replace around step into its equivalent tracked steps.
 *
 * Replace around steps are treated as replace steps in this model. An
 * equivalent replace step will be generated, and then processed via
 * trackReplaceStep().
 */ export function suggestReplaceAroundStep(trackedTransaction, state, doc, step, prevSteps, suggestionId) {
    const handled = suggestSetNodeMarkup(trackedTransaction, state, doc, step, prevSteps, suggestionId);
    if (handled) {
        return true;
    }
    const applied = step.apply(doc).doc;
    if (!applied) return false;
    const from = step.getMap().map(step.from, -1);
    const to = step.getMap().map(step.to, 1);
    const blockRange = applied.resolve(from).blockRange(applied.resolve(to));
    if (!blockRange) return false;
    const replace = replaceStep(doc, step.getMap().invert().map(blockRange.start), step.getMap().invert().map(blockRange.end), applySuggestionsToRange(applied, blockRange.start, blockRange.end));
    if (!replace) return false;
    return suggestReplaceStep(trackedTransaction, state, doc, replace, prevSteps, suggestionId);
}
