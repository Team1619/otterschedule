import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** tailwind-merge, told about the Material 3 type, shape and elevation scales in globals.css. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "display-l", "display-m", "display-s", "headline-l", "headline-m", "headline-s",
        "title-l", "title-m", "title-s", "body-l", "body-m", "body-s", "label-l", "label-m", "label-s",
      ],
      radius: ["shape-xs", "shape-sm", "shape-md", "shape-lg", "shape-xl", "shape-full"],
      shadow: ["elevation-1", "elevation-2", "elevation-3", "elevation-4", "elevation-5"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
