// Not part of the pull request: the probe behind its vtk.js picture.
// Draws vtk.js scenes plainly and under the whole-stride vertex fetch of the
// Galaxy S24, and counts the pixels that differ. Writes the frames and the
// numbers to out/ in the vtk.js root.
//
// To run: put this file and strideRoundedVertexFetch.js in probe/ at the
// vtk.js root and run vitest with a config whose test.include is
// ['probe/**/test*.js']. The build label comes from the BufferObject source.
import { it, expect } from 'vitest';
import { commands } from 'vitest/browser';
import testUtils from 'vtk.js/Sources/Testing/testUtils';

import vtkActor from 'vtk.js/Sources/Rendering/Core/Actor';
import vtkHttpDataSetReader from 'vtk.js/Sources/IO/Core/HttpDataSetReader';
import vtkImageMapper from 'vtk.js/Sources/Rendering/Core/ImageMapper';
import vtkImageSlice from 'vtk.js/Sources/Rendering/Core/ImageSlice';
import vtkMapper from 'vtk.js/Sources/Rendering/Core/Mapper';
import vtkOpenGLRenderWindow from 'vtk.js/Sources/Rendering/OpenGL/RenderWindow';
import vtkRenderWindow from 'vtk.js/Sources/Rendering/Core/RenderWindow';
import vtkRenderer from 'vtk.js/Sources/Rendering/Core/Renderer';
import vtkSphereSource from 'vtk.js/Sources/Filters/Sources/SphereSource';
import { SlicingMode } from 'vtk.js/Sources/Rendering/Core/ImageMapper/Constants';

import bufferObjectSource from 'vtk.js/Sources/Rendering/OpenGL/BufferObject/index.js?raw';
import { installStrideRoundedVertexFetch } from './strideRoundedVertexFetch';

const build = bufferObjectSource.includes('VERTEX_BUFFER_PADDING')
  ? 'padded'
  : 'master';

async function capture(renderWindow, glwindow) {
  const promise = glwindow.captureNextImage();
  renderWindow.render();
  return promise;
}

function countDifferent(a, b) {
  let different = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (
      Math.abs(a.data[i] - b.data[i]) > 2 ||
      Math.abs(a.data[i + 1] - b.data[i + 1]) > 2 ||
      Math.abs(a.data[i + 2] - b.data[i + 2]) > 2
    ) {
      different++;
    }
  }
  return different;
}

async function drawScene(name, translucent) {
  const gc = testUtils.createGarbageCollector();
  const container = gc.registerDOMElement(document.createElement('div'));
  document.body.appendChild(container);

  const renderWindow = gc.registerResource(vtkRenderWindow.newInstance());
  const renderer = gc.registerResource(vtkRenderer.newInstance());
  renderer.setBackground(0, 0, 0);
  renderWindow.addRenderer(renderer);

  const reader = vtkHttpDataSetReader.newInstance({ fetchGzip: true });
  await reader.setUrl(`${__BASE_PATH__}/Data/volume/headsq.vti`);
  await reader.loadData();
  // upright on screen, so the two triangles of the quad are easy to see
  reader.getOutputData().setDirection([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const mapper = gc.registerResource(vtkImageMapper.newInstance());
  mapper.setInputConnection(reader.getOutputPort());
  mapper.setSlicingMode(SlicingMode.K);
  mapper.setSlice(46);
  const slice = gc.registerResource(vtkImageSlice.newInstance());
  slice.setMapper(mapper);
  slice.getProperty().setColorWindow(2000);
  slice.getProperty().setColorLevel(1000);
  renderer.addActor(slice);

  if (translucent) {
    const bounds = reader.getOutputData().getBounds();
    const sphere = vtkSphereSource.newInstance({
      center: [
        (bounds[0] + bounds[1]) / 2,
        (bounds[2] + bounds[3]) / 2,
        (bounds[4] + bounds[5]) / 2,
      ],
      radius: (bounds[1] - bounds[0]) * 0.3,
      thetaResolution: 64,
      phiResolution: 64,
    });
    const sphereMapper = gc.registerResource(vtkMapper.newInstance());
    sphereMapper.setInputConnection(sphere.getOutputPort());
    const actor = gc.registerResource(vtkActor.newInstance());
    actor.setMapper(sphereMapper);
    actor.getProperty().setColor(1, 0.5, 0);
    actor.getProperty().setOpacity(0.5);
    renderer.addActor(actor);
  }

  renderer.getActiveCamera().setParallelProjection(true);
  renderer.resetCamera();
  renderer.getActiveCamera().zoom(1.4);

  const glwindow = gc.registerResource(vtkOpenGLRenderWindow.newInstance());
  glwindow.setContainer(container);
  renderWindow.addView(glwindow);
  glwindow.setSize(400, 400);

  const plain = await capture(renderWindow, glwindow);
  const log = [];
  const uninstall = installStrideRoundedVertexFetch(log);
  let emulated;
  try {
    emulated = await capture(renderWindow, glwindow);
  } finally {
    uninstall();
  }

  const plainPixels = await testUtils.getImageDataFromURI(plain);
  const emulatedPixels = await testUtils.getImageDataFromURI(emulated);
  const result = {
    build,
    scene: name,
    pixels: plainPixels.width * plainPixels.height,
    differentUnderRule: countDifferent(plainPixels, emulatedPixels),
    zeroedAttributes: log.map(({ attribute, offset, stride, bufferSize }) =>
      [attribute, offset, stride, bufferSize].join(' ')
    ),
  };

  for (const [kind, uri] of [
    ['plain', plain],
    ['rule', emulated],
  ]) {
    await commands.writeFile(
      `out/${build}-${name}-${kind}.png`,
      uri.replace(/^data:image\/png;base64,/, ''),
      'base64'
    );
  }
  gc.releaseResources();
  return result;
}

it('draws vtk.js scenes under the whole-stride vertex fetch', async () => {
  const results = [
    await drawScene('image', false),
    await drawScene('translucent', true),
  ];
  await commands.writeFile(
    `out/${build}-results.json`,
    JSON.stringify(results, null, 1)
  );
  console.warn(JSON.stringify(results, null, 1));

  for (const result of results) {
    if (build === 'padded') {
      expect(result.differentUnderRule, result.scene).toBe(0);
    } else {
      expect(result.differentUnderRule, result.scene).toBeGreaterThan(0);
    }
  }
});
