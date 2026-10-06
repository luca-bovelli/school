/** A graph can use clipboard commands without knowing which platform implements them. */
export interface ClipboardPort {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
}
