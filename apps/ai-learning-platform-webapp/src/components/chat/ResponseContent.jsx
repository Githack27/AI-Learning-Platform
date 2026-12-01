import { Component, lazy, memo, Suspense } from 'react'

const MarkdownResponse = lazy(() => import('./markdown/MarkdownResponse.jsx'))
const PlainResponse = ({ content }) => (
  <div className="whitespace-pre-wrap break-words">{content}</div>
)

class ResponseBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidUpdate(previous) {
    if (this.state.failed && previous.content !== this.props.content)
      this.setState({ failed: false })
  }
  render() {
    return this.state.failed ? (
      <PlainResponse content={this.props.content} />
    ) : (
      this.props.children
    )
  }
}

export default memo(function ResponseContent({ content }) {
  return (
    <ResponseBoundary content={content}>
      <Suspense fallback={<PlainResponse content={content} />}>
        <MarkdownResponse content={content} />
      </Suspense>
    </ResponseBoundary>
  )
})
