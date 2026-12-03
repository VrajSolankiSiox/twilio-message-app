import Image, { type StaticImageData } from "next/image";
import "./SidebarArt.css";

/**
 * Decorative figure in the free space under the last sidebar nav item.
 *
 * Render it as the last child of the nav, which must be a flex column: `flex-1 min-h-0`
 * takes exactly the space left over. The figure spans the full width of the nav track
 * and is cut by the track's bottom edge, as if standing behind it; when space is short
 * the bottom is cropped (head stays visible) rather than the whole figure shrinking.
 */
export default function SidebarArt({ src }: { src: StaticImageData }) {
  return (
    <div aria-hidden className="sidebar-art pointer-events-none">
      <div
        className="sidebar-art__figure"
        style={{ aspectRatio: `${src.width} / ${src.height}` }}
      >
        <Image
          src={src}
          alt=""
          fill
          sizes="232px"
          className="object-cover object-top"
        />
      </div>
    </div>
  );
}
