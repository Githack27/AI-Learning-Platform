import { useEffect, useRef } from 'react'
import { Compartment, EditorState } from '@codemirror/state'
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  drawSelection,
  highlightActiveLine,
} from '@codemirror/view'
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands'
import {
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
  indentUnit,
} from '@codemirror/language'
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { lintGutter, setDiagnostics } from '@codemirror/lint'
import { tags } from '@lezer/highlight'
import { editorLanguage, indentFor } from './editorLanguages.js'

function appearance(dark) {
  return [
    EditorView.theme(
      {
        '&': {
          height: '100%',
          minHeight: '280px',
          backgroundColor: dark ? '#1e1e1e' : '#fff',
          color: dark ? '#d4d4d4' : '#1f2937',
        },
        '.cm-scroller': {
          fontFamily: 'var(--font-mono,monospace)',
          fontSize: '13px',
          lineHeight: '24px',
          overflow: 'auto',
        },
        '.cm-content': {
          padding: '16px 0',
          caretColor: dark ? '#fff' : '#0f172a',
        },
        '.cm-line': { padding: '0 16px' },
        '.cm-gutters': {
          minWidth: '44px',
          backgroundColor: dark ? '#1e1e1e' : '#f8fafc',
          color: dark ? '#858585' : '#94a3b8',
          borderRight: '1px solid ' + (dark ? '#29303b' : '#e2e8f0'),
        },
        '.cm-activeLine,.cm-activeLineGutter': {
          backgroundColor: dark ? '#262626' : '#f1f5f9',
        },
        '&.cm-focused': { outline: 'none' },
        '.cm-cursor': { borderLeftColor: dark ? 'white' : '#0f172a' },
        '&.cm-focused .cm-selectionBackground,.cm-selectionBackground,::selection':
          { backgroundColor: dark ? '#264f78' : '#cce5ff' },
        '.cm-tooltip': {
          backgroundColor: dark ? '#252526' : 'white',
          color: dark ? '#eee' : '#0f172a',
          border: '1px solid ' + (dark ? '#444' : '#e2e8f0'),
        },
      },
      { dark },
    ),
    syntaxHighlighting(
      HighlightStyle.define([
        { tag: tags.keyword, color: dark ? '#c586c0' : '#af00db' },
        {
          tag: [tags.typeName, tags.className],
          color: dark ? '#4ec9b0' : '#267f99',
        },
        {
          tag: [tags.string, tags.regexp],
          color: dark ? '#ce9178' : '#a31515',
        },
        {
          tag: [tags.number, tags.bool, tags.null],
          color: dark ? '#b5cea8' : '#098658',
        },
        { tag: tags.comment, color: dark ? '#6a9955' : '#008000' },
        {
          tag: tags.function(tags.variableName),
          color: dark ? '#dcdcaa' : '#795e26',
        },
        {
          tag: [tags.variableName, tags.propertyName],
          color: dark ? '#9cdcfe' : '#001080',
        },
        {
          tag: [tags.tagName, tags.attributeName],
          color: dark ? '#569cd6' : '#800000',
        },
      ]),
    ),
  ]
}
export default function SourceEditor({
  value,
  language,
  isDark,
  onChange,
  onCursor,
  diagnostics = [],
  onReady,
}) {
  const root = useRef(null),
    view = useRef(null),
    callbacks = useRef({ onChange, onCursor, onReady })
  const compartments = useRef({
    language: new Compartment(),
    theme: new Compartment(),
    indent: new Compartment(),
  })
  useEffect(() => {
    callbacks.current = { onChange, onCursor, onReady }
  }, [onChange, onCursor, onReady])
  useEffect(() => {
    const c = compartments.current
    const editor = new EditorView({
      parent: root.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          drawSelection(),
          highlightActiveLine(),
          history(),
          bracketMatching(),
          indentOnInput(),
          closeBrackets(),
          lintGutter(),
          keymap.of([
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.contentAttributes.of({
            'aria-label': 'Code editor',
            spellcheck: 'false',
            autocapitalize: 'off',
            autocorrect: 'off',
          }),
          c.language.of([]),
          c.theme.of(appearance(isDark)),
          c.indent.of([
            indentUnit.of(indentFor(language)),
            EditorState.tabSize.of(
              language === 'go' ? 4 : indentFor(language).length,
            ),
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged)
              callbacks.current.onChange(update.state.doc.toString())
            if (update.docChanged || update.selectionSet) {
              const pos = update.state.selection.main.head,
                line = update.state.doc.lineAt(pos)
              callbacks.current.onCursor({
                line: line.number,
                column: pos - line.from + 1,
              })
            }
          }),
        ],
      }),
    })
    view.current = editor
    callbacks.current.onReady?.({
      focus() {
        editor.focus()
      },
      focusLine(line, column = 1) {
        const doc = editor.state.doc,
          at = doc.line(Math.max(1, Math.min(doc.lines, line)))
        const position = Math.min(at.to, at.from + Math.max(0, column - 1))
        editor.dispatch({
          selection: { anchor: position },
          scrollIntoView: true,
        })
        editor.focus()
      },
    })
    editor.focus()
    return () => {
      view.current = null
      editor.destroy()
    }
    // The editor instance persists; effects below reconfigure its compartments.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== value)
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: value },
      })
  }, [value])
  useEffect(() => {
    view.current?.dispatch({
      effects: compartments.current.theme.reconfigure(appearance(isDark)),
    })
  }, [isDark])
  useEffect(() => {
    let live = true
    editorLanguage(language).then((extension) => {
      if (live && view.current)
        view.current.dispatch({
          effects: [
            compartments.current.language.reconfigure(extension),
            compartments.current.indent.reconfigure([
              indentUnit.of(indentFor(language)),
              EditorState.tabSize.of(
                language === 'go' ? 4 : indentFor(language).length,
              ),
            ]),
          ],
        })
    })
    return () => {
      live = false
    }
  }, [language])
  useEffect(() => {
    const editor = view.current
    if (!editor) return
    editor.dispatch(
      setDiagnostics(
        editor.state,
        diagnostics
          .filter((d) => d.line > 0)
          .map((d) => {
            const line = editor.state.doc.line(
                Math.min(d.line, editor.state.doc.lines),
              ),
              from = Math.min(
                line.to,
                line.from + Math.max(0, (d.column || 1) - 1),
              )
            return {
              from,
              to: Math.min(line.to, from + 1),
              severity: d.severity === 'warning' ? 'warning' : 'error',
              message: d.message,
              source: d.source,
            }
          }),
      ),
    )
  }, [diagnostics, value])
  return (
    <div
      ref={root}
      className="relative min-h-[280px] min-w-0 flex-1 overflow-hidden"
    />
  )
}
