import Image from "next/image";

/** The whole character, standing still. Pass an empty alt where the text beside it already says who speaks. */
export function EchoFigure(props: { size?: number; className?: string; alt?: string }) {
  const { size = 140, className = "", alt = "Echo, a small furry blue cube, waving" } = props;
  return (
    <Image
      src="/echo-cutout.png"
      alt={alt}
      width={size}
      height={Math.round(size * 0.9)}
      style={{ width: size, height: "auto" }}
      className={className}
      preload
    />
  );
}

const CLIPS = {
  hello: { width: 320, height: 260, alt: "Echo, a small furry blue cube, waving hello" },
  thinking: { width: 200, height: 210, alt: "Echo, hand on chin, thinking" },
  reading: { width: 320, height: 312, alt: "Echo, sitting and reading a book" },
};

/**
 * Echo, moving. Made from the videos by scripts/make-echo-clips.py.
 * People who prefer less motion get a still. Set the width with `className`.
 */
export function EchoClip({ clip, className = "" }: { clip: keyof typeof CLIPS; className?: string }) {
  const { width, height, alt } = CLIPS[clip];
  return (
    <picture className="shrink-0">
      <source media="(prefers-reduced-motion: reduce)" srcSet={`/echo-${clip}-still.webp`} />
      {/* next/image would flatten the animation to one frame. */}
      <img src={`/echo-${clip}.webp`} alt={alt} width={width} height={height} className={`h-auto ${className}`} />
    </picture>
  );
}
