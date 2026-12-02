import { StreamLanguage } from '@codemirror/language'
export const indentFor = (language) =>
  ['python', 'java', 'cpp', 'c', 'csharp', 'rust'].includes(language)
    ? '    '
    : language === 'go'
      ? '\t'
      : '  '
export async function editorLanguage(language) {
  switch (language) {
    case 'python':
      return (await import('@codemirror/lang-python')).python()
    case 'javascript':
      return (await import('@codemirror/lang-javascript')).javascript()
    case 'typescript':
      return (await import('@codemirror/lang-javascript')).javascript({
        typescript: true,
      })
    case 'java':
      return (await import('@codemirror/lang-java')).java()
    case 'c':
    case 'cpp':
      return (await import('@codemirror/lang-cpp')).cpp()
    case 'csharp':
      return StreamLanguage.define(
        (await import('@codemirror/legacy-modes/mode/clike')).csharp,
      )
    case 'go':
      return (await import('@codemirror/lang-go')).go()
    case 'rust':
      return (await import('@codemirror/lang-rust')).rust()
    case 'sql': {
      const { sql, SQLite } = await import('@codemirror/lang-sql')
      return sql({ dialect: SQLite })
    }
    case 'xml':
      return (await import('@codemirror/lang-html')).html({
        autoCloseTags: true,
      })
    case 'css':
      return (await import('@codemirror/lang-css')).css()
    case 'json':
      return (await import('@codemirror/lang-json')).json()
    case 'bash': {
      const { shell } = await import('@codemirror/legacy-modes/mode/shell')
      // The upstream shell tokenizer has no indentation rules. Track structural
      // tokens, excluding strings and comments, for the standard shell blocks.
      return StreamLanguage.define({
        ...shell,
        startState: () => ({
          ...shell.startState(),
          lastCode: '',
          lastIndent: 0,
          lineCode: '',
          lineIndent: 0,
        }),
        token(stream, state) {
          if (stream.sol()) {
            state.lineCode = ''
            state.lineIndent = stream.indentation()
          }
          const style = shell.token(stream, state)
          state.lineCode += /string|comment/.test(style || '')
            ? ' '
            : stream.current()
          if (stream.eol() && state.lineCode.trim()) {
            state.lastCode = state.lineCode.trim()
            state.lastIndent = state.lineIndent
          }
          return style
        },
        indent(state, textAfter, context) {
          const opens = /(?:\bthen|\bdo|\belse|\{)$|^case\b.*\bin$/.test(
            state.lastCode,
          )
          const closes = /^\s*(?:(?:fi|done|esac|else|elif)\b|\})/.test(
            textAfter,
          )
          return Math.max(
            0,
            state.lastIndent +
              (opens ? context.unit : 0) -
              (closes ? context.unit : 0),
          )
        },
        languageData: {
          ...shell.languageData,
          indentOnInput: /^\s*(?:fi|done|esac|else|elif|\})\s*$/,
        },
      })
    }
    default:
      return []
  }
}
