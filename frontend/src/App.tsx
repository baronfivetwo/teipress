import { TeiEditor } from "./TeiEditor";
import "./TeiEditor.css";

export default function App() {
  return (
    <main style={{ maxWidth: "1200px", margin: "2rem auto", padding: "0 1rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>TEI Word Processor</h1>
      <TeiEditor />
    </main>
  );
}
