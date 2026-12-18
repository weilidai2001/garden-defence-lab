// Editing a program: find, insert, move, copy and delete blocks. A program is
// { version: 1, instructions: [block, ...] } and an IF block holds two more lists, then and else.
// Every function here changes the program in place.

let counter = 0;

export function newId() {
  counter++;
  return 'b' + Date.now().toString(36) + counter.toString(36);
}

export function emptyProgram() {
  return { version: 1, instructions: [] };
}

export function clone(program) {
  return JSON.parse(JSON.stringify(program));
}

// Give every block a fresh id (for copies, so the two plans never share ids).
export function reId(program) {
  const fix = (list) =>
    list.forEach((ins) => {
      ins.id = newId();
      if (ins.type === 'if') {
        fix(ins.then || (ins.then = []));
        fix(ins.else || (ins.else = []));
      }
    });
  fix(program.instructions);
  return program;
}

export function fromStarter(starter) {
  return reId({ version: 1, instructions: JSON.parse(JSON.stringify(starter || [])).map((b) => Object.assign({ failure: 'wait' }, b)) });
}

// Where a block lives: { list, index, ins, owner, branch } (owner is the IF holding the list).
export function find(program, id) {
  let found = null;
  const look = (list, owner, branch) => {
    for (let i = 0; i < list.length && !found; i++) {
      const ins = list[i];
      if (ins.id === id) {
        found = { list, index: i, ins, owner, branch };
        return;
      }
      if (ins.type === 'if') {
        look(ins.then || [], ins, 'then');
        look(ins.else || [], ins, 'else');
      }
    }
  };
  look(program.instructions, null, null);
  return found;
}

// The list a target names: { owner: IF id or null, branch: 'then' | 'else' | null }.
export function targetList(program, target) {
  if (!target || !target.owner) return program.instructions;
  const f = find(program, target.owner);
  if (!f || f.ins.type !== 'if') return program.instructions;
  return f.ins[target.branch] || (f.ins[target.branch] = []);
}

// Insert after the selected block, or at the end of the chosen list. Returns the new block.
export function insert(program, block, where) {
  block.id = block.id || newId();
  if (where && where.after) {
    const f = find(program, where.after);
    if (f) {
      f.list.splice(f.index + 1, 0, block);
      return block;
    }
  }
  targetList(program, where).push(block);
  return block;
}

export function remove(program, id) {
  const f = find(program, id);
  if (f) f.list.splice(f.index, 1);
  return f;
}

export function duplicate(program, id) {
  const f = find(program, id);
  if (!f) return null;
  const copy = JSON.parse(JSON.stringify(f.ins));
  const prog = reId({ instructions: [copy] });
  f.list.splice(f.index + 1, 0, prog.instructions[0]);
  return prog.instructions[0];
}

// Move a block one place up or down. At the edge of an IF branch it steps out of the IF.
export function move(program, id, dir) {
  const f = find(program, id);
  if (!f) return false;
  const j = f.index + dir;
  if (j >= 0 && j < f.list.length) {
    const [b] = f.list.splice(f.index, 1);
    f.list.splice(j, 0, b);
    return true;
  }
  if (f.owner) {
    const parent = find(program, f.owner.id);
    const [b] = f.list.splice(f.index, 1);
    parent.list.splice(parent.index + (dir > 0 ? 1 : 0), 0, b);
    return true;
  }
  return false;
}

// The plant blocks in reading order, numbered the way the program list numbers them.
export function numbered(program) {
  const out = [];
  let n = 0;
  const walkList = (list, branch) => {
    for (const ins of list) {
      n++;
      out.push({ ins, n, branch });
      if (ins.type === 'if') {
        walkList(ins.then || [], 'then');
        walkList(ins.else || [], 'else');
      }
    }
  };
  walkList(program.instructions, null);
  return out;
}

export function plantAt(program, row, col) {
  return numbered(program).filter((x) => x.ins.type === 'plant' && x.ins.row === row && x.ins.col === col);
}
