import { rebasePos } from "./rebasePos.js";
import { getSuggestionMarks } from "./utils.js";
/**
 * Ajouté : note un changement de type ou d'attribut. Si un changement attend déjà sa revue, la valeur
 * d'origine est gardée ; revenir à cette valeur efface la marque. Un bloc ajouté et pas encore accepté garde
 * sa marque d'ajout : son style fait partie de l'ajout.
 */ export function markChange(marks, modification, change) {
    if (marks.some((mark)=>mark.type.name === "insertion")) return marks;
    const same = (mark)=>mark.type === modification && mark.attrs["type"] === change.type && (change.type !== "attr" || mark.attrs["attrName"] === change.attrName);
    const existing = marks.find(same);
    if (existing) {
        marks = existing.removeFromSet(marks);
        change = { ...change, previousValue: existing.attrs["previousValue"] };
    }
    if ((change.previousValue ?? null) === (change.newValue ?? null)) return marks;
    return modification.create(change).addToSet(marks);
}
/**
 * Ajouté : le type et les attributs d'un bloc forment un seul changement, accepté ou refusé d'un bloc.
 * Il appartient à la dernière révision qui l'a touché.
 */ export function ownChanges(marks, modification, id) {
    for (const mark of marks){
        if (mark.type !== modification || mark.attrs["type"] === "mark" || mark.attrs["id"] === id) continue;
        marks = modification.create({ ...mark.attrs, id }).addToSet(mark.removeFromSet(marks));
    }
    return marks;
}
/**
 * Transform an attr mark step into its equivalent tracked steps.
 *
 * Attr steps are processed normally, and then a modification
 * mark is added to the node as well, to track the change.
 */ export function trackAttrStep(trackedTransaction, state, _doc, step, prevSteps, suggestionId) {
    const { modification } = getSuggestionMarks(state.schema);
    const rebasedPos = rebasePos(step.pos, prevSteps, trackedTransaction.steps);
    const $pos = trackedTransaction.doc.resolve(rebasedPos);
    const node = $pos.nodeAfter;
    if (!node || node.attrs[step.attr] === step.value) return true;
    const marks = ownChanges(markChange(node.marks, modification, {
        id: suggestionId,
        type: "attr",
        attrName: step.attr,
        previousValue: node?.attrs[step.attr],
        newValue: step.value
    }), modification, suggestionId);
    trackedTransaction.setNodeMarkup(rebasedPos, null, // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    {
        ...node?.attrs,
        [step.attr]: step.value
    }, marks);
    return true;
}
