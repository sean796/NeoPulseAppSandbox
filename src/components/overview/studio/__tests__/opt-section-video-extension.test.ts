/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { OptSectionVideo } from "../opt-section-video-extension";

describe("OptSectionVideo", () => {
  it("keeps wp-block-video markup instead of stripping it", () => {
    const html =
      '<figure class="wp-block-video"><video controls preload="metadata" style="max-height:540px;width:auto;max-width:100%;margin:0 auto;display:block;" src="https://example.com/hd/skylight.mp4"></video><figcaption class="wp-element-caption">Duette skylight demo</figcaption></figure><p>After video.</p>';
    const editor = new Editor({
      extensions: [StarterKit.configure({ heading: { levels: [2, 3] } }), OptSectionVideo],
      content: html,
    });
    const out = editor.getHTML();
    editor.destroy();
    expect(out).toContain('src="https://example.com/hd/skylight.mp4"');
    expect(out).toContain("wp-block-video");
    expect(out).toContain("Duette skylight demo");
    expect(out).toContain("After video.");
  });

  it("keeps bare video tags", () => {
    const editor = new Editor({
      extensions: [StarterKit, OptSectionVideo],
      content: '<p>Lead</p><video src="https://example.com/a.mp4" controls></video>',
    });
    const out = editor.getHTML();
    editor.destroy();
    expect(out).toContain('src="https://example.com/a.mp4"');
  });
});
