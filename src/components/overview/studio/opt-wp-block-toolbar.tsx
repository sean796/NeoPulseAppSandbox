import type { Editor } from "@tiptap/react";
import {
  Bold,
  ChevronDown,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  RemoveFormatting,
  Sparkles,
  Strikethrough,
  Table as TableIcon,
  Undo2,
  Unlink,
  Wand2,
} from "lucide-react";
import {
  OPT_SOLID_ICON_AMBER,
  OPT_SOLID_ICON_CYAN,
  OPT_SOLID_ICON_DELETE,
  OPT_SOLID_ICON_EMERALD,
  OPT_SOLID_ICON_FUCHSIA,
  OPT_SOLID_ICON_INDIGO,
  OPT_SOLID_ICON_LIME,
  OPT_SOLID_ICON_MEETING,
  OPT_SOLID_ICON_REPORT,
  OPT_SOLID_ICON_ROSE,
  OPT_SOLID_ICON_SETTINGS,
  OPT_SOLID_ICON_SHARE,
  OPT_SOLID_ICON_SKILLS,
  OPT_SOLID_ICON_SLATE,
  OPT_SOLID_ICON_STONE,
  OPT_SOLID_ICON_VIOLET,
  OPT_SOLID_PILL_CYAN,
  OPT_SOLID_PILL_EMERALD,
  OPT_SOLID_PILL_MEETING,
  OPT_SOLID_PILL_PURPLE,
  OPT_SOLID_PILL_REPORT,
  OPT_SOLID_PILL_SETTINGS,
  OPT_SOLID_PILL_SKY,
} from "@/components/overview/studio/opt-solid-neon-btn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui";
import { cn } from "@/lib/utils";

export type OptWpBlockAiActions = {
  disabled?: boolean;
  onHeader: () => void;
  /** Optional: rewrite H3 subheadings in this section only. */
  onH3?: () => void;
  onCopy: () => void;
  onBoth: () => void;
  /** Optional: redo internal links in this section only. */
  onLinks?: () => void;
  /** Optional: Wikipedia citation (entity / SAP sitemap only). */
  onWikipediaLinks?: () => void;
  /** Optional: insert internal section image (Hunter Douglas repo or site library). */
  onImage?: () => void;
  /** Optional: Local Image (SAP place photo / AISEO in-content local) for this section. */
  onLocalImage?: () => void;
  /** Optional: insert internal section video (Hunter Douglas repo or site library). */
  onVideo?: () => void;
  headerTitle?: string;
  h3Title?: string;
  copyTitle?: string;
  bothTitle?: string;
  linksTitle?: string;
  wikipediaLinksTitle?: string;
  imageTitle?: string;
  localImageTitle?: string;
  videoTitle?: string;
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
      <div className="opt-wp-block-toolbar__row" role="group" aria-label="Format">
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
            solidClass={OPT_SOLID_ICON_EMERALD}
            active={Boolean(editor?.isActive("bulletList"))}
            disabled={formatDisabled}
            label="Bullet list"
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <List className="h-4 w-4" aria-hidden />
          </NeonBtn>
          <NeonBtn
            solidClass={OPT_SOLID_ICON_CYAN}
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
            solidClass={OPT_SOLID_ICON_INDIGO}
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
        <div className="opt-wp-block-toolbar__divider" aria-hidden />
        <div className="opt-wp-block-toolbar__group" role="group" aria-label="Edit">
          <NeonBtn
            solidClass={OPT_SOLID_ICON_VIOLET}
            disabled={formatDisabled || !editor?.can().undo()}
            label="Undo"
            onClick={() => editor?.chain().focus().undo().run()}
          >
            <Undo2 className="h-4 w-4" aria-hidden />
          </NeonBtn>
          <NeonBtn
            solidClass={OPT_SOLID_ICON_FUCHSIA}
            disabled={formatDisabled || !editor?.can().redo()}
            label="Redo"
            onClick={() => editor?.chain().focus().redo().run()}
          >
            <Redo2 className="h-4 w-4" aria-hidden />
          </NeonBtn>
          <NeonBtn
            solidClass={OPT_SOLID_ICON_AMBER}
            active={Boolean(editor?.isActive("paragraph"))}
            disabled={formatDisabled}
            label="Paragraph"
            onClick={() => editor?.chain().focus().setParagraph().run()}
          >
            <Pilcrow className="h-4 w-4" aria-hidden />
          </NeonBtn>
          <NeonBtn
            solidClass={OPT_SOLID_ICON_ROSE}
            disabled={formatDisabled || !editor?.isActive("link")}
            label="Unlink"
            onClick={() => editor?.chain().focus().extendMarkRange("link").unsetLink().run()}
          >
            <Unlink className="h-4 w-4" aria-hidden />
          </NeonBtn>
        </div>
        <div className="opt-wp-block-toolbar__divider" aria-hidden />
        <div className="opt-wp-block-toolbar__group" role="group" aria-label="Extras">
          <NeonBtn
            solidClass={OPT_SOLID_ICON_LIME}
            active={Boolean(editor?.isActive("strike"))}
            disabled={formatDisabled}
            label="Strikethrough"
            onClick={() => editor?.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="h-4 w-4" aria-hidden />
          </NeonBtn>
          <NeonBtn
            solidClass={OPT_SOLID_ICON_SLATE}
            disabled={formatDisabled}
            label="Horizontal rule"
            onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          >
            <Minus className="h-4 w-4" aria-hidden />
          </NeonBtn>
          <NeonBtn
            solidClass={OPT_SOLID_ICON_STONE}
            disabled={formatDisabled}
            label="Clear formatting"
            onClick={() => editor?.chain().focus().unsetAllMarks().run()}
          >
            <RemoveFormatting className="h-4 w-4" aria-hidden />
          </NeonBtn>
        </div>
      </div>
      {ai ? (
        <div className="opt-wp-block-toolbar__row" role="group" aria-label="AI rewrite">
          <div className="opt-wp-block-toolbar__group">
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
            {ai.onH3 ? (
              <button
                type="button"
                className={cn(OPT_SOLID_PILL_MEETING, ai.disabled && "opacity-50")}
                disabled={ai.disabled}
                title={ai.h3Title ?? "Rewrite H3 subheadings"}
                aria-label={ai.h3Title ?? "Rewrite H3 subheadings"}
                onMouseDown={(e) => e.preventDefault()}
                onClick={ai.onH3}
              >
                <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
                <span>H3</span>
              </button>
            ) : null}
            <button
              type="button"
              className={cn(OPT_SOLID_PILL_SKY, ai.disabled && "opacity-50")}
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
              className={cn(OPT_SOLID_PILL_PURPLE, ai.disabled && "opacity-50")}
              disabled={ai.disabled}
              title={ai.bothTitle ?? "Rewrite section heading and copy"}
              aria-label={ai.bothTitle ?? "Rewrite section heading and copy"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={ai.onBoth}
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
              <span>Section</span>
            </button>
            {ai.onLinks && ai.onWikipediaLinks ? (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(OPT_SOLID_PILL_EMERALD, ai.disabled && "opacity-50")}
                    disabled={ai.disabled}
                    title={ai.linksTitle ?? "Section link options"}
                    aria-label={ai.linksTitle ?? "Section link options"}
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
                    <span>Links</span>
                    <ChevronDown className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  sideOffset={6}
                  className="opt-wp-block-toolbar-menu min-w-[12rem] border-0 bg-zinc-900 p-1 text-white shadow-lg"
                  onCloseAutoFocus={(e) => e.preventDefault()}
                >
                  <DropdownMenuItem
                    className="cursor-pointer text-base text-white focus:bg-zinc-800 focus:text-white"
                    disabled={ai.disabled}
                    onSelect={() => ai.onLinks?.()}
                  >
                    Internal
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer text-base text-white focus:bg-zinc-800 focus:text-white"
                    disabled={ai.disabled}
                    onSelect={() => ai.onWikipediaLinks?.()}
                  >
                    Wikipedia
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : ai.onLinks ? (
              <button
                type="button"
                className={cn(OPT_SOLID_PILL_EMERALD, ai.disabled && "opacity-50")}
                disabled={ai.disabled}
                title={ai.linksTitle ?? "Redo section links"}
                aria-label={ai.linksTitle ?? "Redo section links"}
                onMouseDown={(e) => e.preventDefault()}
                onClick={ai.onLinks}
              >
                <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
                <span>Links</span>
              </button>
            ) : null}
            {ai.onImage || ai.onLocalImage ? (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(OPT_SOLID_PILL_REPORT, ai.disabled && "opacity-50")}
                    disabled={ai.disabled}
                    title={ai.imageTitle ?? "Section image options"}
                    aria-label={ai.imageTitle ?? "Section image options"}
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
                    <span>Image</span>
                    <ChevronDown className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  sideOffset={6}
                  className="opt-wp-block-toolbar-menu min-w-[12rem] border-0 bg-zinc-900 p-1 text-white shadow-lg"
                  onCloseAutoFocus={(e) => e.preventDefault()}
                >
                  {ai.onImage ? (
                    <DropdownMenuItem
                      className="cursor-pointer text-base text-white focus:bg-zinc-800 focus:text-white"
                      disabled={ai.disabled}
                      onSelect={() => ai.onImage?.()}
                    >
                      Internal
                    </DropdownMenuItem>
                  ) : null}
                  {ai.onLocalImage ? (
                    <DropdownMenuItem
                      className="cursor-pointer text-base text-white focus:bg-zinc-800 focus:text-white"
                      disabled={ai.disabled}
                      onSelect={() => ai.onLocalImage?.()}
                    >
                      Local image
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
            {ai.onVideo ? (
              <button
                type="button"
                className={cn(OPT_SOLID_PILL_CYAN, ai.disabled && "opacity-50")}
                disabled={ai.disabled}
                title={ai.videoTitle ?? "Insert internal section video"}
                aria-label={ai.videoTitle ?? "Insert internal section video"}
                onMouseDown={(e) => e.preventDefault()}
                onClick={ai.onVideo}
              >
                <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
                <span>Video</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
