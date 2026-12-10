import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

export function AssistantMarkdown({ text }: { text: string }) {
  return (
    <div className="min-w-0 space-y-3 break-words text-[15px] leading-relaxed [&_code]:rounded [&_code]:bg-surface-muted [&_code]:px-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-surface-muted [&_pre]:p-3 [&_td]:border [&_td]:border-border-default [&_td]:p-2 [&_th]:border [&_th]:border-border-default [&_th]:bg-surface-muted [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-5">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        disallowedElements={["img", "input"]}
        urlTransform={(url) => (/^(https?:\/\/|\/(?![/\\]))/i.test(url) ? url : "")}
        components={{
          a: ({ href, children }) =>
            href ? (
              <a href={href} rel="noopener noreferrer" className="text-brand-primary underline">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}
