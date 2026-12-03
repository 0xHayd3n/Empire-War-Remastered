// Three's compileAsync polls material programs after compile() returns. A
// tactical reload can dispose a material or the renderer before the next poll.
export async function compileUntilReady(renderer, scene, camera, targetScene, stopped, delay = () => new Promise(resolve => setTimeout(resolve, 10))) {
  if (stopped()) return scene;
  const materials = renderer.compile(scene, camera, targetScene);
  while (!stopped()) {
    for (const material of materials) {
      const program = renderer.properties.get(material).currentProgram;
      if (!program || program.isReady()) materials.delete(material);
    }
    if (!materials.size) break;
    await delay();
  }
  return scene;
}
