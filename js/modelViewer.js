// Visor 3D del modelo exportado desde Revit (glTF/GLB de la vista 3D por defecto).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export class ModelViewer {
  constructor(container) {
    this.container = container;
    this.scene = null;
    this.renderer = null;
    this.camera = null;
    this.controls = null;
    this.model = null;
    this._raf = null;
    this._loadedUrl = null;
  }

  _init() {
    if (this.renderer) return;
    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x2b3038);

    this.camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 100000);
    this.camera.position.set(30, 30, 30);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(window.devicePixelRatio || 1);
    this.renderer.setSize(w, h);
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x444455, 1.1);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(1, 2, 1.5);
    this.scene.add(dir);
    this.scene.add(new THREE.GridHelper(200, 40, 0x3b82f6, 0x404654));

    window.addEventListener('resize', () => this._resize());
  }

  _resize() {
    if (!this.renderer || this.container.hidden) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  async load(url) {
    this._init();
    if (this._loadedUrl === url) return; // ya cargado
    if (this.model) { this.scene.remove(this.model); this.model = null; }

    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    this.model = gltf.scene;
    this.scene.add(this.model);
    this._frameModel();
    this._loadedUrl = url;
  }

  _frameModel() {
    const box = new THREE.Box3().setFromObject(this.model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 10;

    this.controls.target.copy(center);
    const dist = maxDim * 1.6;
    this.camera.position.set(center.x + dist, center.y + dist * 0.8, center.z + dist);
    this.camera.near = maxDim / 1000;
    this.camera.far = maxDim * 100;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  start() {
    this._init();
    this._resize();
    const loop = () => {
      this._raf = requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    if (!this._raf) loop();
  }

  stop() {
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
  }
}
