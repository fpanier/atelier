import { TextSelection } from "prosemirror-state";
import { Transform } from "prosemirror-transform";
import { findSuggestionMarkEnd } from "./findSuggestionMarkEnd.js";
import { suggestChangesKey } from "./plugin.js";
import { getSuggestionMarks } from "./utils.js";
/**
 * Given a node and a transform, add a set of steps to the
 * transform that applies all marks of type markTypeToApply
 * and reverts all marks of type markTypeToRevert.
 *
 * If suggestionId is provided, will only add steps that impact
 * deletions, insertions, and modifications with that id.
 */ function applySuggestionsToTransform(node, tr, markTypeToApply, markTypeToRevert, suggestionId, from, to) {
    const toApplyIsInSet = suggestionId === undefined ? (marks)=>markTypeToApply.isInSet(marks) : (marks)=>{
        const mark = markTypeToApply.isInSet(marks);
        return mark && mark.attrs["id"] === suggestionId ? mark : undefined;
    };
    const toRevertIsInSet = suggestionId === undefined ? (marks)=>markTypeToRevert.isInSet(marks) : (marks)=>{
        const mark = markTypeToRevert.isInSet(marks);
        return mark && mark.attrs["id"] === suggestionId ? mark : undefined;
    };
    const isToApply = toApplyIsInSet(node.marks);
    if (isToApply) {
        if (node.isInline) {
            tr.removeMark(0, node.nodeSize, markTypeToApply);
        } else {
            tr.removeNodeMark(0, markTypeToApply);
        }
    }
    node.descendants((child, pos)=>{
        if (from !== undefined && pos < from) {
            return true;
        }
        if (to !== undefined && pos > to) {
            return false;
        }
        const isToRevert = toRevertIsInSet(child.marks);
        const isToApply = toApplyIsInSet(child.marks);
        if (!isToRevert && !isToApply) {
            return true;
        }
        if (isToRevert) {
            const { pos: deletionFrom, deleted } = tr.mapping.mapResult(pos);
            if (deleted) return false;
            const deletionTo = findSuggestionMarkEnd(tr.doc.resolve(deletionFrom + child.nodeSize), markTypeToRevert);
            // check if the previous and the next text part is a space
            // if so, we can delete the whole text part
            const prevChar = tr.doc.textBetween(deletionFrom - 1, deletionFrom, "x", "x");
            // Adapté : à la toute fin du document, il n'y a pas de caractère suivant à lire.
            const nextChar = deletionTo < tr.doc.content.size ? tr.doc.textBetween(deletionTo, deletionTo + 1, "x", "x") : "";
            const addedRange = prevChar === " " && nextChar === " " ? 1 : 0;
            tr.deleteRange(deletionFrom, deletionTo + addedRange);
            return false;
        }
        const insertionFrom = tr.mapping.map(pos);
        const insertionTo = insertionFrom + child.nodeSize;
        if (child.isInline) {
            tr.removeMark(insertionFrom, insertionTo, markTypeToApply);
            if (child.text === "\u200B") {
                tr.delete(insertionFrom, insertionTo);
            }
        } else {
            tr.removeNodeMark(insertionFrom, markTypeToApply);
        }
        return true;
    });
}
// Adapté : la valeur d'origine est rétablie en une fois, sans les attributs que le type d'origine ne connaît pas.
function revertModifications(mods, pos, tr) {
    const node = tr.doc.nodeAt(pos), schema = node.type.schema;
    const nodeType = mods.find((mod)=>mod.attrs["type"] === "nodeType");
    const type = nodeType ? schema.nodes[nodeType.attrs["previousValue"]] : node.type;
    const known = type.spec.attrs ?? {}, attrs = {};
    for (const name of Object.keys(known))if (name in node.attrs) attrs[name] = node.attrs[name];
    for (const mod of mods){
        if (mod.attrs["type"] === "attr" && typeof mod.attrs["attrName"] === "string") {
            if (mod.attrs["attrName"] in known) attrs[mod.attrs["attrName"]] = mod.attrs["previousValue"];
        } else if (mod.attrs["type"] === "mark") {
            if (mod.attrs["previousValue"]) {
                tr.addNodeMark(pos, schema.markFromJSON(mod.attrs["previousValue"]));
            } else if (mod.attrs["newValue"]) {
                tr.removeNodeMark(pos, schema.markFromJSON(mod.attrs["newValue"]));
            }
        } else if (mod.attrs["type"] !== "nodeType") {
            throw new Error("Unknown modification type");
        }
    }
    if (nodeType || mods.some((mod)=>mod.attrs["type"] === "attr")) tr.setNodeMarkup(pos, type, attrs, tr.doc.nodeAt(pos).marks);
}
// Adapté : un même bloc peut porter les changements de plusieurs révisions, seuls ceux de la révision demandée sont touchés.
function modificationsOf(modification, id, marks) {
    return marks.filter((mark)=>mark.type === modification && (id === undefined || mark.attrs["id"] === id));
}
function settleModifications(node, pos, tr, dir, modification, id) {
    const mods = modificationsOf(modification, id, node.marks);
    if (!mods.length) return;
    for (const mod of mods)tr.removeNodeMark(pos, mod);
    if (dir < 0) revertModifications(mods, pos, tr);
}
function applyModificationsToTransform(node, tr, dir, suggestionId, from, to) {
    const { modification } = getSuggestionMarks(node.type.schema);
    node.descendants((child, pos)=>{
        if (from !== undefined && pos < from) {
            return true;
        }
        if (to !== undefined && pos > to) {
            return false;
        }
        settleModifications(child, pos, tr, dir, modification, suggestionId);
        return true;
    });
}
export function applySuggestionsToNode(node) {
    const { deletion, insertion } = getSuggestionMarks(node.type.schema);
    const transform = new Transform(node);
    applySuggestionsToTransform(node, transform, insertion, deletion);
    applyModificationsToTransform(node, transform, 1);
    return transform.doc;
}
export function applySuggestionsToRange(doc, from, to) {
    // blockRange can only return null if a predicate is provided
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    const nodeRange = doc.resolve(from).blockRange(doc.resolve(to));
    const { deletion, insertion } = getSuggestionMarks(doc.type.schema);
    const transform = new Transform(doc);
    applySuggestionsToTransform(doc, transform, insertion, deletion, undefined, nodeRange.start, nodeRange.end);
    applyModificationsToTransform(doc, transform, 1, undefined, nodeRange.start, nodeRange.end);
    return transform.doc.slice(transform.mapping.map(from), transform.mapping.map(to));
}
/**
 * Command that applies all tracked changes in a document.
 *
 * This means that all content within deletion marks will be deleted.
 * Insertion marks and modification marks will be removed, and their
 * contents left in the doc.
 */ export function applySuggestions(state, dispatch) {
    const { deletion, insertion } = getSuggestionMarks(state.schema);
    const tr = state.tr;
    applySuggestionsToTransform(state.doc, tr, insertion, deletion);
    applyModificationsToTransform(tr.doc, tr, 1);
    tr.setMeta(suggestChangesKey, {
        skip: true
    });
    dispatch?.(tr);
    return true;
}
/**
 * Command that applies all tracked changes in specified range.
 *
 * This means that all content within deletion marks will be deleted.
 * Insertion marks and modification marks will be removed, and their
 * contents left in the doc.
 */ export function applySuggestionsInRange(from, to) {
    return (state, dispatch)=>{
        const { deletion, insertion } = getSuggestionMarks(state.schema);
        const tr = state.tr;
        applySuggestionsToTransform(state.doc, tr, insertion, deletion, undefined, from, to);
        applyModificationsToTransform(tr.doc, tr, 1, undefined, from, to);
        tr.setMeta(suggestChangesKey, {
            skip: true
        });
        dispatch?.(tr);
        return true;
    };
}
/**
 * Command that applies a given tracked change to a document.
 *
 * This means that all content within the deletion mark will be deleted.
 * The insertion mark and modification mark will be removed, and their
 * contents left in the doc.
 */ export function applySuggestion(suggestionId, from, to) {
    return (state, dispatch)=>{
        const { deletion, insertion } = getSuggestionMarks(state.schema);
        const tr = state.tr;
        applySuggestionsToTransform(state.doc, tr, insertion, deletion, suggestionId, from, to);
        applyModificationsToTransform(tr.doc, tr, 1, suggestionId, from, to);
        if (!tr.steps.length) return false;
        tr.setMeta(suggestChangesKey, {
            skip: true
        });
        dispatch?.(tr);
        return true;
    };
}
/**
 * Command that reverts all tracked changes in a document.
 *
 * This means that all content within insertion marks will be deleted.
 * Deletion marks will be removed, and their contents left in the doc.
 * Modifications tracked in modification marks will be reverted.
 */ export function revertSuggestions(state, dispatch) {
    const { deletion, insertion } = getSuggestionMarks(state.schema);
    const tr = state.tr;
    applySuggestionsToTransform(state.doc, tr, deletion, insertion);
    applyModificationsToTransform(tr.doc, tr, -1);
    tr.setMeta(suggestChangesKey, {
        skip: true
    });
    dispatch?.(tr);
    return true;
}
/**
 * Command that reverts all tracked changes in specified range.
 *
 * This means that all content within insertion marks will be deleted.
 * Deletion marks will be removed, and their contents left in the doc.
 * Modifications tracked in modification marks will be reverted.
 */ export function revertSuggestionsInRange(from, to) {
    return (state, dispatch)=>{
        const { deletion, insertion } = getSuggestionMarks(state.schema);
        const tr = state.tr;
        applySuggestionsToTransform(state.doc, tr, deletion, insertion, undefined, from, to);
        applyModificationsToTransform(tr.doc, tr, -1, undefined, from, to);
        tr.setMeta(suggestChangesKey, {
            skip: true
        });
        dispatch?.(tr);
        return true;
    };
}
/**
 * Command that reverts a given tracked change in a document.
 *
 * This means that all content within the insertion mark will be deleted.
 * The deletion mark will be removed, and their contents left in the doc.
 * Modifications tracked in modification marks will be reverted.
 */ export function revertSuggestion(suggestionId, from, to) {
    return (state, dispatch)=>{
        const { deletion, insertion } = getSuggestionMarks(state.schema);
        const tr = state.tr;
        applySuggestionsToTransform(state.doc, tr, deletion, insertion, suggestionId, from, to);
        applyModificationsToTransform(tr.doc, tr, -1, suggestionId, from, to);
        if (!tr.steps.length) return false;
        tr.setMeta(suggestChangesKey, {
            skip: true
        });
        dispatch?.(tr);
        return true;
    };
}
/**
 * Command that updates the selection to cover an existing change.
 */ export function selectSuggestion(suggestionId) {
    return (state, dispatch)=>{
        const { deletion, insertion, modification } = getSuggestionMarks(state.schema);
        let changeStart = null;
        let changeEnd = null;
        state.doc.descendants((node, pos)=>{
            const mark = node.marks.find((mark)=>mark.type === insertion || mark.type === deletion || mark.type === modification);
            if (mark?.attrs["id"] !== suggestionId) return true;
            if (changeStart === null) {
                changeStart = pos;
                changeEnd = pos + node.nodeSize;
                return false;
            }
            changeEnd = pos + node.nodeSize;
            return false;
        });
        if (changeStart === null || changeEnd === null) {
            return false;
        }
        if (!dispatch) return true;
        dispatch(state.tr.setSelection(TextSelection.create(state.doc, changeStart, changeEnd)).scrollIntoView());
        return true;
    };
}
/** Command that enables suggest changes */ export function enableSuggestChanges(state, dispatch) {
    if (!suggestChangesKey.getState(state)) return false;
    if (!dispatch) return true;
    dispatch(state.tr.setMeta(suggestChangesKey, {
        skip: true,
        enabled: true
    }));
    return true;
}
/** Command that disables suggest changes */ export function disableSuggestChanges(state, dispatch) {
    if (!suggestChangesKey.getState(state)) return false;
    if (!dispatch) return true;
    dispatch(state.tr.setMeta(suggestChangesKey, {
        skip: true,
        enabled: false
    }));
    return true;
}
/** Command that toggles suggest changes on or off */ export function toggleSuggestChanges(state, dispatch) {
    const pluginState = suggestChangesKey.getState(state);
    if (!pluginState) return false;
    if (!dispatch) return true;
    dispatch(state.tr.setMeta(suggestChangesKey, {
        skip: true,
        enabled: !pluginState.enabled
    }));
    return true;
}
