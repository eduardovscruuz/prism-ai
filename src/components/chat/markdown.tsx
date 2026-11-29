"use client";

import { isValidElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { CopyButton } from "./copy-button";

/** Texto puro de um nó React (para copiar blocos de código). */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none break-words prose-pre:bg-muted prose-pre:text-foreground prose-code:before:content-none prose-code:after:content-none">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer nofollow" />,
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          pre: ({ node: _node, children, ...props }) => (
            <div className="group/code relative">
              <CopyButton
                text={textOf(children).replace(/\n$/, "")}
                label="Copiar código"
                className="absolute top-1.5 right-1.5 bg-background/80 opacity-0 transition-opacity group-hover/code:opacity-100 focus-visible:opacity-100"
              />
              <pre {...props}>{children}</pre>
            </div>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
