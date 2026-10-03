// Deliberately NOT HTML: only exact <u>...</u> markers become underline nodes.
// All source text (including scripts, links and other tags) is escaped by React.
export default function ExerciseText({ text }: { text: string }) {
  return text
    .split(/(<u>[^<>]*<\/u>)/g)
    .map((part, index) =>
      part.startsWith("<u>") && part.endsWith("</u>") ? (
        <u key={index}>{part.slice(3, -4)}</u>
      ) : (
        <span key={index}>{part}</span>
      ),
    );
}
