// The agents that somebody cut off, or is cutting off, so that a call of theirs that was still waiting in the portal does nothing
// (oiksys.agent-connections.v1). The connector refuses the next ones. In memory: what was waiting ends with the portal too.
export class AgentCuts {
  #over = new Set();
  #trying = new Set();

  /** Whether that connection does nothing here. An attempt counts only for the person whose connection they say it is. */
  has(id, person) { return this.#over.has(id) || [...this.#trying].some(one => one.id === id && one.person === person); }

  /** One attempt. The agent stops when it begins, before `first`, what has to be done before asking the connector. `end` asks it and gives null if there is no such
   * connection of that person. If nobody knows whether it was cut, the agent goes on stopped until a list says so. Each attempt is apart: one that fails does not undo another. */
  async attempt(id, person, first, end) {
    const one = { id, person, doubt: false };
    this.#trying.add(one);
    try {
      await first();
      const ended = await end().catch(error => { one.doubt = true; throw error; });
      if (ended) this.#over.add(id);
      return ended;
    } finally { if (!one.doubt) this.#trying.delete(one); }
  }

  /** Reads connections, and learns from them which ones are over. It settles the attempts that were in doubt before it was asked, and not the ones of now. */
  async read(list) {
    const doubts = [...this.#trying].filter(one => one.doubt), connections = await list();
    for (const { id, ended_at } of connections) {
      if (ended_at !== null) this.#over.add(id);
      for (const one of doubts) if (one.id === id) this.#trying.delete(one);
    }
    return connections;
  }
}
