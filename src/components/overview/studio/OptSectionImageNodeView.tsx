import type { ReactNodeViewProps } from "@tiptap/react";
import { cn } from "@/lib/utils";
import { OptSectionMediaBlockChrome } from "@/components/overview/studio/OptSectionMediaBlockChrome";

/** Paper image block with shared remove chrome. */
export function OptSectionImageNodeView({
  node,
  deleteNode,
  selected,
}: ReactNodeViewProps) {
  const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
  const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
  const title = typeof node.attrs.title === "string" ? node.attrs.title : undefined;
  const caption =
    typeof node.attrs.caption === "string" && node.attrs.caption.trim()
      ? node.attrs.caption.trim()
      : "";
  const className =
    typeof node.attrs.class === "string" && node.attrs.class.trim()
      ? node.attrs.class
      : undefined;
  const width = node.attrs.width != null ? Number(node.attrs.width) : undefined;
  const height = node.attrs.height != null ? Number(node.attrs.height) : undefined;

  return (
    <OptSectionMediaBlockChrome
      selected={selected}
      removeLabel="Remove image"
      onRemove={deleteNode}
      className="opt-section-image-block"
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          title={title}
          width={Number.isFinite(width) ? width : undefined}
          height={Number.isFinite(height) ? height : undefined}
          className={cn("opt-section-media-block__image", className)}
          draggable={false}
        />
      ) : null}
      {caption ? (
        <figcaption className="wp-element-caption mt-1 text-center text-base text-zinc-600">
          {caption}
        </figcaption>
      ) : null}
    </OptSectionMediaBlockChrome>
  );
}
