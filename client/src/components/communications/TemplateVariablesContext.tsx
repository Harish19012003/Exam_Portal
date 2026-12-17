/**
 * extra template variables
 *
 * Besides the built-in tags, a host can offer more — e.g. Panda Flow offers the fields the flow collects, so a message
 * can say `{{first_name}}`. The composer provides them here so the Variables panel, the preview and the unknown-tag
 * check all see the same list without threading a prop through every component.
 */

import { createContext, useContext } from 'react'
import type { TemplateVariable } from './templateVariables'

const ExtraVariablesContext = createContext<TemplateVariable[]>([])

export const ExtraVariablesProvider = ExtraVariablesContext.Provider
export const useExtraVariables = () => useContext(ExtraVariablesContext)

/** Heading the Variables panel shows above the extra tags (e.g. "From this flow", "For this template"). */
const ExtraVariablesLabelContext = createContext('From this flow')

export const ExtraVariablesLabelProvider = ExtraVariablesLabelContext.Provider
export const useExtraVariablesLabel = () => useContext(ExtraVariablesLabelContext)

/**
 * Which built-in tags the Variables panel suggests. `null` = all of them. A host that knows the context (e.g. a
 * Panda Flow) passes just the relevant names. This only shapes the suggestions — a tag typed by hand, or one
 * in an existing template, is still valid.
 */
const BuiltInScopeContext = createContext<string[] | null>(null)

export const BuiltInScopeProvider = BuiltInScopeContext.Provider
export const useBuiltInScope = () => useContext(BuiltInScopeContext)
