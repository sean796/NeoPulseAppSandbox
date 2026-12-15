import React from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import {
  OptWpBlockToolbar,
  type OptWpBlockAiActions,
} from "@/components/overview/studio/opt-wp-block-toolbar";
import { OptSectionImage } from "@/components/overview/studio/opt-section-image-extension";
import { OptSectionVideo } from "@/components/overview/studio/opt-section-video-extension";
import { cn } from "@/lib/utils";
import { Field } from "@/ui";
import { resolveHtmlAssetUrls } from "@/lib/elementor-page-content/resolve-html-asset-urls";
import { normalizeSectionProseHtml } from "@/lib/elementor-page-content/extract-text-editor-prose";
import { ensureCommunicationLinksInHtml } from "@/lib/content-generation/nap-audit";

const EDITOR_CONTENT_CLASS = cn(
  "overview-section-prose-editor min-h-24 w-full px-1 py-2 text-base leading-relaxed outline-none",
  "[&_.ProseMirror]:min-h-24 [&_.ProseMirror]:outline-none",
);

/** Two-row candy toolbar (format + wand). Keep in sync with opt-wp-paper.css row heights. */
const TOOLBAR_HEIGHT_PX = 72;
const TOOLBAR_OFFSET_PX = 8;

function isOptToolbarFocusTarget(node: EventTarget | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  return Boolean(
    node.closest(".opt-wp-block-toolbar") || node.closest(".opt-wp-block-toolbar-menu"),
  );
}

/** Nearest ancestor that actually scrolls (paper canvas), not the window. */
function getOverflowYScrollParent(el: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const oy = window.getComputedStyle(node).overflowY;
    if (oy === "auto" || oy === "scroll" || oy === "overlay") return node;
    node = node.parentElement;
  }
  return null;
}

export const OverviewSectionProseEditor = React.memo(function OverviewSectionProseEditor({
  value,
  readOnly = false,
  placeholder = "Section copy",
  siteUrl,
  className,
  showToolbarOnFocusOnly = false,
  aiActions = null,
  title,
  onTitleChange,
  titlePlaceholder,
  titleAriaLabel,
  onChange,
}: {
  value: string;
  readOnly?: boolean;
  placeholder?: string;
  siteUrl?: string;
  className?: string;
  /** Kept for HMR compatibility; toolbar shows whenever this box is focused. */
  showToolbarOnFocusOnly?: boolean;
  /** Optional AI rewrite actions shown in the floating toolbar for this block. */
  aiActions?: OptWpBlockAiActions | null;
  /** Optional section heading (same box as body so click/select shows toolbar). */
  title?: string;
  onTitleChange?: (next: string) => void;
  titlePlaceholder?: string;
  titleAriaLabel?: string;
  onChange?: (html: string) => void;
}) {
  void showToolbarOnFocusOnly;
  const boxRef = React.useRef<HTMLDivElement>(null);
  const [boxFocused, setBoxFocused] = React.useState(false);
  const [toolbarPos, setToolbarPos] = React.useState<{ top: number; left: number } | null>(null);
  const [tick, setTick] = React.useState(0);
  const resolvedValue = React.useMemo(() => {
    const normalized = ensureCommunicationLinksInHtml(normalizeSectionProseHtml(value));
    return siteUrl?.trim() ? resolveHtmlAssetUrls(normalized, siteUrl) : normalized;
  }, [value, siteUrl]);
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const focusedRef = React.useRef(false);

  const extensions = React.useMemo(
    () => [
      StarterKit.configure({
        codeBlock: false,
        heading: { levels: [2, 3, 4] },
        link: false,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        // Keep tel:/mailto: clean (no forced target=_blank on communication links).
        HTMLAttributes: {},
      }),
      TableKit.configure({
        table: { resizable: false },
      }),
      OptSectionImage.configure({
        inline: false,
        allowBase64: true,
      }),
      OptSectionVideo,
      Placeholder.configure({ placeholder }),
    ],
    [placeholder],
  );

  const editor = useEditor({
    extensions,
    content: resolvedValue || "",
    editable: !readOnly,
    onUpdate: ({ editor: ed }) => {
      onChangeRef.current?.(ensureCommunicationLinksInHtml(ed.getHTML()));
      setTick((n) => n + 1);
    },
    onSelectionUpdate: () => {
      setTick((n) => n + 1);
    },
    onFocus: () => {
      focusedRef.current = true;
      setBoxFocused(true);
    },
    onBlur: () => {
      focusedRef.current = false;
    },
    editorProps: {
      attributes: {
        class: EDITOR_CONTENT_CLASS,
      },
    },
  });

  const updateToolbarPos = React.useCallback(() => {
    const el = boxRef.current;
    if (!el || !boxFocused || readOnly) {
      setToolbarPos(null);
      return;
    }
    const box = el.getBoundingClientRect();
    const scroller = getOverflowYScrollParent(el);
    const clip = scroller?.getBoundingClientRect() ?? {
      top: 0,
      left: 0,
      bottom: window.innerHeight,
      right: window.innerWidth,
    };

    const visibleTop = Math.max(box.top, clip.top);
    const visibleBottom = Math.min(box.bottom, clip.bottom);
    // Section fully scrolled out of the paper pane: drop the toolbar.
    if (visibleBottom <= visibleTop + 4) {
      setToolbarPos(null);
      return;
    }

    // Sticky WP-style: float above the block, pin to scrollport top when the
    // block head scrolls away (never clamp to the browser window edge).
    const idealTop = box.top - TOOLBAR_HEIGHT_PX - TOOLBAR_OFFSET_PX;
    const minTop = clip.top + TOOLBAR_OFFSET_PX;
    const maxTop = Math.max(minTop, visibleBottom - TOOLBAR_HEIGHT_PX - TOOLBAR_OFFSET_PX);
    const top = Math.min(Math.max(idealTop, minTop), maxTop);
    const left = Math.max(clip.left + TOOLBAR_OFFSET_PX, box.left);

    setToolbarPos({ top, left });
  }, [boxFocused, readOnly]);

  React.useLayoutEffect(() => {
    updateToolbarPos();
  }, [updateToolbarPos, boxFocused, tick]);

  React.useEffect(() => {
    if (!boxFocused) return;
    const onScrollOrResize = () => updateToolbarPos();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [boxFocused, updateToolbarPos]);

  React.useEffect(() => {
    editor?.setEditable(!readOnly);
    if (readOnly) {
      focusedRef.current = false;
      setBoxFocused(false);
      setToolbarPos(null);
    }
  }, [editor, readOnly]);

  React.useEffect(() => {
    if (!editor || (focusedRef.current && !readOnly)) return;
    const current = editor.getHTML();
    if (current !== resolvedValue) {
      editor.commands.setContent(resolvedValue || "", { emitUpdate: false });
    }
  }, [editor, resolvedValue, readOnly]);

  const handleBoxFocusCapture = () => {
    if (!readOnly) setBoxFocused(true);
  };

  const handleBoxBlurCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    // Keep open when focus moves into the portaled toolbar or its Image dropdown
    // (Radix menus portal to body; relatedTarget is often null on the first blur).
    if (isOptToolbarFocusTarget(next)) return;
    window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (isOptToolbarFocusTarget(active)) return;
      if (document.querySelector(".opt-wp-block-toolbar-menu[data-state='open']")) return;
      setBoxFocused(false);
      setToolbarPos(null);
    });
  };

  const showToolbar = !readOnly && boxFocused && toolbarPos != null;
  const hasTitle = typeof title === "string" && typeof onTitleChange === "function";

  if (!editor) {
    return (
      <div className={cn("relative flex min-h-24 flex-col bg-transparent", className)}>
        {hasTitle ? <div className="h-12 shrink-0" aria-hidden /> : null}
        <div className="min-h-24 flex-1 bg-transparent" aria-hidden />
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      className={cn("relative flex flex-col gap-0 rounded-none border-0 bg-transparent", className)}
      onFocusCapture={handleBoxFocusCapture}
      onBlurCapture={handleBoxBlurCapture}
    >
      {showToolbar && typeof document !== "undefined"
        ? createPortal(
            <div
              className="pointer-events-auto fixed z-[80]"
              style={{ top: toolbarPos.top, left: toolbarPos.left }}
            >
              <OptWpBlockToolbar editor={editor} ai={aiActions} />
            </div>,
            document.body,
          )
        : null}
      {hasTitle ? (
        <div className="flex min-h-12 shrink-0 items-center">
          <Field
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder={titlePlaceholder ?? "Heading"}
            aria-label={titleAriaLabel ?? "Heading"}
            disabled={readOnly}
            className="!h-12 !min-h-12 !border-0 !bg-transparent !text-xl !font-bold !text-zinc-900 placeholder:!font-bold placeholder:!text-zinc-400"
          />
        </div>
      ) : null}
      <div className="min-h-24 bg-transparent">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
});
