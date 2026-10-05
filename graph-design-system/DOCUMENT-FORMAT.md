# Tiptap graph document

Graph Notes persists ordinary Tiptap/ProseMirror JSON. A graph is a block inside a larger document; rich text and graph objects use the same `type`, `attrs`, `content`, `text`, and `marks` vocabulary.

```json
{
  "type": "doc",
  "content": [
    { "type": "paragraph", "content": [{ "type": "text", "text": "My notes" }] },
    {
      "type": "graph",
      "attrs": { "id": "graph-1", "version": 2, "settings": {}, "metadata": {} },
      "content": [
        {
          "type": "graphGroup",
          "attrs": { "id": "g1", "label": "", "x": 10, "y": 20, "metadata": {} },
          "content": [{
            "type": "graphNode",
            "attrs": { "id": "n1", "label": "Evidence", "x": 0, "y": 0, "metadata": {} },
            "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "A finding", "marks": [{ "type": "bold" }] }] }]
          }]
        },
        { "type": "graphNode", "attrs": { "id": "n2", "label": "Conclusion", "x": 300, "y": 0, "metadata": {} }, "content": [{ "type": "paragraph" }] },
        { "type": "graphEdge", "attrs": { "id": "e1", "source": "n1", "target": "n2", "label": "supports", "metadata": {} } }
      ]
    },
    { "type": "paragraph" }
  ]
}
```

A group's position is local to its parent. A note's body contains rich text blocks, while its label remains a graph title. Connections reference stable IDs and live directly inside the graph. Optional extension data belongs in `metadata`.

Install `graphExtensions` from `@graph-notes/design-system/tiptap` alongside your editor's text extensions, such as StarterKit. `graph`, `graphGroup`, `graphNode`, and `graphEdge` are actual Tiptap node extensions; the test suite calls the resulting ProseMirror schema's `nodeFromJSON(...).check()`.

`fromGraphDocument(doc, graphId?)` indexes one graph for the physics engine. `toGraphDocument(state)` writes its edits back into a Tiptap document. Surrounding paragraphs, other graphs, document attributes, rich text marks and metadata survive unchanged. Clear canvas empties only the chosen graph, preserving the rest of the notebook. With multiple graphs, pass the target graph ID; the default is the first graph. The internal `GraphState` is a spatial index, not an export format. It avoids repeatedly walking rich text during simulation.

Version 1 graph JSON imports migrate automatically. Device storage writes to `graph-notebook-v2` and retains the original `graph-notebook-v1` value. Import failures retain the previous document and offer recovery. The same object, connection, text and file limits apply to imports and commands.

The current note pane edits plain text. Opening a note or changing its title preserves rich text. Changing its plain text body replaces its rich text blocks with paragraphs. A rich text editing UI can use these bodies directly; it is not yet installed in the pane.

Schema design follows the [Tiptap Node API](https://tiptap.dev/docs/editor/extensions/custom-extensions/create-new/node). Custom text node types must also be installed in the host editor's schema.
