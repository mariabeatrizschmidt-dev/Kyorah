export class SseDecoder {
  #buffer = "";

  push(chunk) {
    this.#buffer += chunk;
    const events = [];
    let separator;

    while ((separator = /\r\n\r\n|\n\n|\r\r/.exec(this.#buffer))) {
      events.push(this.#buffer.slice(0, separator.index));
      this.#buffer = this.#buffer.slice(separator.index + separator[0].length);
    }

    return events;
  }

  finish() {
    if (!this.#buffer) return [];
    const event = this.#buffer;
    this.#buffer = "";
    return [event];
  }
}

export function getSseEventData(event) {
  const lines = event.split(/\r\n|\r|\n/);
  const data = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""));

  return data.length ? data.join("\n") : undefined;
}
