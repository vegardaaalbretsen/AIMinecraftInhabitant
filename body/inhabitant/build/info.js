// What the compiler needs to know about blocks, from minecraft-data: whether a name is a block, and its states.
import minecraftData from 'minecraft-data';

export function blockInfo(version) {
  const data = minecraftData(version);
  return (name) => {
    const b = data.blocksByName[name];
    return b ? { states: (b.states ?? []).map((s) => s.name) } : null;
  };
}
