import type { DocumentJSON, JSONNode } from "../document/types";
const text = (value: string, marks?: JSONNode["marks"]): JSONNode => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});
const paragraph = (...content: JSONNode[]): JSONNode => ({
  type: "paragraph",
  content,
});
export const SAMPLE_NOTE: DocumentJSON = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 1 },
      content: [text("A closer look at cells")],
    },
    paragraph(text("Biology · Lecture notes", [{ type: "italic" }])),
    paragraph(
      text("Every living thing begins with a cell. "),
      text("Structure determines function", [{ type: "bold" }]),
      text("—and understanding the parts makes the whole easier to remember."),
    ),
    { type: "heading", attrs: { level: 2 }, content: [text("The essentials")] },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            paragraph(text("The membrane controls what enters and leaves.")),
          ],
        },
        {
          type: "listItem",
          content: [paragraph(text("The nucleus stores genetic information."))],
        },
        {
          type: "listItem",
          content: [
            paragraph(text("Mitochondria turn stored energy into ATP.")),
          ],
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        paragraph(
          text(
            "Think of the cell as a system: each part depends on the others.",
          ),
        ),
      ],
    },
    {
      type: "heading",
      attrs: { level: 2 },
      content: [text("Compare and connect")],
    },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: ["Structure", "What it does"].map((label) => ({
            type: "tableHeader",
            content: [paragraph(text(label))],
          })),
        },
        {
          type: "tableRow",
          content: ["Membrane", "Selective transport"].map((label) => ({
            type: "tableCell",
            content: [paragraph(text(label))],
          })),
        },
        {
          type: "tableRow",
          content: ["Ribosome", "Protein synthesis"].map((label) => ({
            type: "tableCell",
            content: [paragraph(text(label))],
          })),
        },
      ],
    },
    {
      type: "heading",
      attrs: { level: 2 },
      content: [text("Before the next lecture")],
    },
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: true },
          content: [paragraph(text("Review the organelles"))],
        },
        {
          type: "taskItem",
          attrs: { checked: false },
          content: [
            paragraph(text("Explain active transport in my own words")),
          ],
        },
      ],
    },
    paragraph(),
  ],
};
