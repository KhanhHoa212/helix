/** Water absorbs contrast and warm light as the dolphin moves away. */
export function waterDepth(depth: number) {
  const near = Math.max(0, Math.min(1, depth));
  return {
    scale: 0.62 + 0.38 * near,
    opacity: 0.62 + 0.38 * near,
    filter: `saturate(${(0.68 + 0.32 * near).toFixed(2)}) brightness(${(0.87 + 0.13 * near).toFixed(2)}) blur(${((1 - near) * 0.7).toFixed(2)}px)`,
  };
}
