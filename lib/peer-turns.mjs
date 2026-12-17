// Keep exchanges intact when two apps are generating at the same time.
export function turnsOf(messages) {
  const turns = [];
  for (const m of messages) {
    if (m.phase === 'commentary' || m.phase === 'analysis') continue;
    if (m.role === 'user' || !turns.length || m.origin !== turns.at(-1).origin ||
        (m.turnId && turns.at(-1).key !== m.turnId)) {
      turns.push({key: m.turnId, origin:m.origin, at:m.tsMs || 0, messages:[]});
    }
    turns.at(-1).messages.push(m);
  }
  return turns;
}

// Host anchors are explicit IDs, never inferred from a title.
export function peerBlocks(turns, isHost) {
  const blocks = [];
  let waiting = [];
  for (const turn of turns) {
    if (isHost(turn)) {
      if (waiting.length && turn.key) {
        blocks.push({before:turn.key, turns:waiting});
        waiting = [];
      }
      continue;
    }
    const question = turn.messages.find(m=>m.role==='user')?.text;
    const answer = turn.messages.filter(m=>m.role==='assistant').map(m=>m.text).join('\n\n');
    if (question && answer) waiting.push({question,answer,at:turn.at,origin:turn.origin});
  }
  if (waiting.length) blocks.push({before:null, after:turns.filter(isHost).at(-1)?.key, turns:waiting});
  return blocks;
}
