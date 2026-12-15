import type { Editor } from "@tiptap/react";
import {
  Bold,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Sparkles,
  Table as TableIcon,
  Wand2,
} from "lucide-react";
import {
  OPT_SOLID_ICON_DELETE,
  OPT_SOLID_ICON_MEETING,
  OPT_SOLID_ICON_REPORT,
  OPT_SOLID_ICON_SETTINGS,
  OPT_SOLID_ICON_SHARE,
  OPT_SOLID_ICON_SKILLS,
  OPT_SOLID_PILL_SETTINGS,
  OPT_SOLID_PILL_SHARE,
  OPT_SOLID_PILL_SKILLS,
} from "@/components/overview/studio/opt-solid-neon-btn";
import { cn } from "@/lib/utils";

export type OptWpBlockAiActions = {
  disabled?: boolean;
  onHeader: () => void;
  onCopy: () => void;
  onBoth: () => void;
  headerTitle?: string;
  copyTitle?: string;
  bothTitle?: string;
};

function NeonBtn({
  solidClass,
  active,
  label,
  disabled,
  onClick,
  children,
}: {
  solidClass: string;
  active?: boolean;
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(solidClass, active && "ring-2 ring-inset ring-white", disabled && "opacity-50")}
      aria-label={label}
      title={label}
      aria-pressed={active ? true : undefined}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Dark floating toolbar with solid neon buttons. Parent controls visibility. */
export function OptWpBlockToolbar({
  editor,
  ai,
  className,
}: {
  editor: Editor | null;
  ai?: OptWpBlockAiActions | null;
  className?: string;
}) {
  const formatDisabled = !editor || !editor.isEditable;

  const addLink = () => {
    if (!editor) return;
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("URL", prev ?? "https://");
    if (url === null) return;
    if (url === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  return (
    <div
      className={cn("opt-wp-block-toolbar", className)}
      role="toolbar"
      aria-label="Block toolbar"
    >
      <div className="opt-wp-block-toolbar__group" role="group" aria-label="Headings">
        <NeonBtn
          solidClass={OPT_SOLID_ICON_SETTINGS}
          active={Boolean(editor?.isActive("heading", { level: 2 }))}
          disabled={formatDisabled}
          label="Heading 2"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-4 w-4" aria-hidden />
        </NeonBtn>
        <NeonBtn
          solidClass={OPT_SOLID_ICON_MEETING}
          active={Boolean(editor?.isActive("heading", { level: 3 }))}
          disabled={formatDisabled}
          label="Heading 3"
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 className="h-4 w-4" aria-hidden />
        </NeonBtn>
      </div>
      <div className="opt-wp-block-toolbar__divider" aria-hidden />
      <div className="opt-wp-block-toolbar__group" role="group" aria-label="Inline">
        <NeonBtn
          solidClass={OPT_SOLID_ICON_SHARE}
          active={Boolean(editor?.isActive("bold"))}
          disabled={formatDisabled}
          label="Bold"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <Bold className="h-4 w-4" aria-hidden />
        </NeonBtn>
        <NeonBtn
          solidClass={OPT_SOLID_ICON_SKILLS}
          active={Boolean(editor?.isActive("italic"))}
          disabled={formatDisabled}
          label="Italic"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-4 w-4" aria-hidden />
        </NeonBtn>
        <NeonBtn
          solidClass={OPT_SOLID_ICON_REPORT}
          active={Boolean(editor?.isActive("link"))}
          disabled={formatDisabled}
          label="Link"
          onClick={addLink}
        >
          <Link2 className="h-4 w-4" aria-hidden />
        </NeonBtn>
      </div>
      <div className="opt-wp-block-toolbar__divider" aria-hidden />
      <div className="opt-wp-block-toolbar__group" role="group" aria-label="Blocks">
        <NeonBtn
          solidClass={OPT_SOLID_ICON_SETTINGS}
          active={Boolean(editor?.isActive("bulletList"))}
          disabled={formatDisabled}
          label="Bullet list"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" aria-hidden />
        </NeonBtn>
        <NeonBtn
          solidClass={OPT_SOLID_ICON_MEETING}
          active={Boolean(editor?.isActive("orderedList"))}
          disabled={formatDisabled}
          label="Numbered list"
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="h-4 w-4" aria-hidden />
        </NeonBtn>
        <NeonBtn
          solidClass={OPT_SOLID_ICON_DELETE}
          active={Boolean(editor?.isActive("blockquote"))}
          disabled={formatDisabled}
          label="Blockquote"
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-4 w-4" aria-hidden />
        </NeonBtn>
        <NeonBtn
          solidClass={OPT_SOLID_ICON_SKILLS}
          active={Boolean(editor?.isActive("table"))}
          disabled={formatDisabled}
          label="Insert 3x3 table"
          onClick={() =>
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
        >
          <TableIcon className="h-4 w-4" aria-hidden />
        </NeonBtn>
      </div>
      {ai ? (
        <>
          <div className="opt-wp-block-toolbar__divider" aria-hidden />
          <div className="opt-wp-block-toolbar__group" role="group" aria-label="AI rewrite">
            <button
              type="button"
              className={cn(OPT_SOLID_PILL_SETTINGS, ai.disabled && "opacity-50")}
              disabled={ai.disabled}
              title={ai.headerTitle ?? "Rewrite heading"}
              aria-label={ai.headerTitle ?? "Rewrite heading"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={ai.onHeader}
            >
              <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
              <span>H2</span>
            </button>
            <button
              type="button"
              className={cn(OPT_SOLID_PILL_SHARE, ai.disabled && "opacity-50")}
              disabled={ai.disabled}
              title={ai.copyTitle ?? "Rewrite copy"}
              aria-label={ai.copyTitle ?? "Rewrite copy"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={ai.onCopy}
            >
              <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
              <span>Copy</span>
            </button>
            <button
              type="button"
              className={cn(OPT_SOLID_PILL_SKILLS, ai.disabled && "opacity-50")}
              disabled={ai.disabled}
              title={ai.bothTitle ?? "Rewrite heading and copy"}
              aria-label={ai.bothTitle ?? "Rewrite heading and copy"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={ai.onBoth}
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
              <span>Both</span>
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
