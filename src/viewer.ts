import {
  Box3, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera,
  Scene, Texture, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export interface ModelViewer {
  load(url: string, progress: (percent: number | undefined) => void): Promise<void>;
  setActive(value: boolean): void;
  getScreenBounds(): { left: number; right: number; top: number; bottom: number } | undefined;
  dispose(): void;
}

export function setupViewer(element: HTMLElement, label = 'Laceby village sign'): ModelViewer {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.setAttribute('aria-label', `${label}. Drag to rotate, scroll to zoom, right-drag or use arrow keys to pan.`);
  renderer.domElement.tabIndex = 0;
  element.append(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, .01, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  controls.enableDamping = true;
  controls.autoRotate = !reducedMotion.matches;
  controls.autoRotateSpeed = .65;
  controls.listenToKeyEvents(renderer.domElement);
  const updateMotion = () => { controls.autoRotate = !reducedMotion.matches; };
  reducedMotion.addEventListener('change', updateMotion);

  scene.add(new HemisphereLight(0xffffff, 0x7d8792, 2.6));
  const keyLight = new DirectionalLight(0xfffaf4, 3);
  keyLight.position.set(-3, 4, 5);
  scene.add(keyLight);
  const fillLight = new DirectionalLight(0xd8e5f4, 1.2);
  fillLight.position.set(4, 1, -3);
  scene.add(fillLight);
  const content = new Group();
  scene.add(content);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let size = new Vector3(2.4, 2.7, .3);
  let loaded = false;
  let active = false;
  let disposed = false;
  let lastFrame = performance.now();

  function frameModel() {
    const tan = Math.tan(camera.fov * Math.PI / 360);
    const distance = Math.max(size.y / (2 * tan), size.x / (2 * tan * camera.aspect)) * 1.08 + size.z / 2;
    camera.position.set(0, 0, distance);
    controls.target.set(0, 0, 0);
    controls.minDistance = Math.max(size.z, .3);
    controls.maxDistance = distance * 4;
    controls.update(0);
  }

  async function load(url: string, progress: (percent: number | undefined) => void) {
    const { scene: model } = await loader.loadAsync(url, (event) => {
      progress(event.total ? Math.min(100, Math.round(event.loaded / event.total * 100)) : undefined);
    });
    const box = new Box3().setFromObject(model);
    const originalSize = box.getSize(new Vector3());
    const extent = Math.max(originalSize.x, originalSize.y, originalSize.z);
    if (!Number.isFinite(extent) || extent <= 0) throw Error('The model has no visible geometry.');
    model.position.sub(box.getCenter(new Vector3()));
    content.add(model);
    content.scale.setScalar(2.7 / extent);
    size = originalSize.multiplyScalar(2.7 / extent);
    loaded = true;
    frameModel();
  }

  function resize() {
    const { width, height } = element.getBoundingClientRect();
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    if (loaded) frameModel();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(element);
  resize();

  function render() {
    const now = performance.now();
    const delta = Math.min((now - lastFrame) / 1000, .1);
    lastFrame = now;
    controls.update(delta);
    renderer.render(scene, camera);
  }

  function updateAnimation() {
    lastFrame = performance.now();
    renderer.setAnimationLoop(active && !document.hidden ? render : null);
  }
  function getScreenBounds() {
    if (!loaded || disposed) return;
    content.updateWorldMatrix(true, true); camera.updateMatrixWorld();
    const box = new Box3().setFromObject(content), rect = element.getBoundingClientRect();
    const points = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const p = new Vector3(x, y, z).project(camera);
      points.push([rect.left + (p.x + 1) * rect.width / 2, rect.top + (1 - p.y) * rect.height / 2]);
    }
    return { left: Math.min(...points.map(p => p[0])), right: Math.max(...points.map(p => p[0])),
      top: Math.min(...points.map(p => p[1])), bottom: Math.max(...points.map(p => p[1])) };
  }
  document.addEventListener('visibilitychange', updateAnimation);

  return {
    load,
    getScreenBounds,
    setActive(value) {
      if (disposed) return;
      active = value;
      controls.enabled = value;
      updateAnimation();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      document.removeEventListener('visibilitychange', updateAnimation);
      reducedMotion.removeEventListener('change', updateMotion);
      content.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        child.geometry.dispose();
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
          for (const texture of Object.values(material)) if (texture instanceof Texture) {
            const image = texture.image;
            if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close();
            texture.dispose();
          }
          material.dispose();
        }
      });
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
