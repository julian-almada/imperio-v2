import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";

import { photoAlignmentKey, readPhotoAlignment } from "./engine/surveyPhotos.js";
import { DOOR_PROFILE_ALLOWANCE, HANDLE_FINISHES } from "./engine/doorHandle.js";

const NO_LIGHTS = [];
const NO_DIMENSIONS = [];
export default function RoomScene({ boxes, lights = NO_LIGHTS, lighting = "off", dimensions = NO_DIMENSIONS, photoId, photoUrl, photoWall, photoAlignment, leftWall, onGeneratePhoto, finishMode, onSelectModule, selectedPanelId, onMovePanel }) {
  const viewport = useRef(null);
  const dimensionLabels = useRef(new Map());
  const controlsRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const [frontsOpen, setFrontsOpen] = useState(false);
  const [quality, setQuality] = useState(() => !matchMedia("(pointer: coarse)").matches);
  const [touchOrbit, setTouchOrbit] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const touchOrbitRef = useRef(false);
  touchOrbitRef.current = touchOrbit;
  const openRef = useRef(false);
  const cameraState = useRef(null);
  const frontStates = useRef(new Map());
  const modeRef = useRef(null);
  modeRef.current = { finishMode, onSelectModule, selectedPanelId, onMovePanel };
  const editable = Boolean(onMovePanel);
  const [captureStatus, setCaptureStatus] = useState("");
  const [generating, setGenerating] = useState(false);
  const [photoRender, setPhotoRender] = useState("");
  const alignmentKey = photoAlignmentKey(photoId);
  const [alignment, setAlignment] = useState(() => readPhotoAlignment(photoId, photoAlignment));
  const alignmentRef = useRef(alignment);
  alignmentRef.current = alignment;
  useEffect(() => {
    const host = viewport.current;
    const scene = new THREE.Scene();
    if (!photoUrl) scene.background = new THREE.Color("#323735");
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: Boolean(photoUrl) });
    } catch {
      setFailed(true);
      return undefined;
    }
    setFailed(false);
    renderer.setPixelRatio(Math.min(quality ? Math.max(devicePixelRatio, 1.5) : devicePixelRatio, quality ? 2 : 1.25));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = !photoUrl;
    renderer.shadowMap.type = quality ? THREE.PCFShadowMap : THREE.BasicShadowMap;
    host.appendChild(renderer.domElement);
    const group = new THREE.Group();
    const textures = new Map();
    const loader = new THREE.TextureLoader();
    const moving = [];
    let active = true;
    for (const box of boxes) {
      if (photoUrl && box.architecture) continue;
      const material = new THREE.MeshStandardMaterial({ color: box.color || "#ffffff",
        roughness: box.architecture ? .92 : { matte: .79, satin: .48, gloss: .24 }[box.finish] ?? .67 });
      if (box.led) {
        material.color.set(lighting === "off" ? "#9aa6a1" : box.color);
        if (lighting !== "off") {
          material.emissive.set(box.color);
          material.emissiveIntensity = .8;
        }
      }
      if (box.texture) {
        if (!textures.has(box.texture)) {
          const entry = { materials: [] };
          entry.texture = loader.load(box.texture, texture => {
            if (!active) return;
            for (const target of entry.materials) {
              target.map = texture;
              target.color.set("#ffffff");
              target.needsUpdate = true;
            }
            renderer.render(scene, camera);
          }, undefined, () => {});
          entry.texture.colorSpace = THREE.SRGBColorSpace;
          entry.texture.wrapS = entry.texture.wrapT = THREE.RepeatWrapping;
          entry.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          textures.set(box.texture, entry);
        }
        textures.get(box.texture).materials.push(material);
      }
      const profile = box.motion?.hardware === "manijon";
      const topProfile = profile && box.motion.kind === "drawer";
      const horizontalProfile = profile && (box.motion.lift || topProfile);
      const allowance = profile ? Math.max(0, Math.min(DOOR_PROFILE_ALLOWANCE, (horizontalProfile ? box.h : box.motion.span) - 1)) : 0;
      const acrossZ = profile && Math.abs(Math.sin(box.motion.angle)) > .5;
      const panelW = box.w - (profile && !horizontalProfile && !acrossZ ? allowance : 0);
      const panelH = box.h - (horizontalProfile ? allowance : 0);
      const panelD = box.d - (profile && !horizontalProfile && acrossZ ? allowance : 0);
      const geometry = new THREE.BoxGeometry(panelW, panelH, panelD);
      if (profile) {
        if (horizontalProfile) geometry.translate(0, (topProfile ? -1 : 1) * allowance / 2, 0);
        else {
          const shift = (box.motion.hinge || -1) * allowance / 2;
          geometry.translate(Math.cos(box.motion.angle) * shift, 0, -Math.sin(box.motion.angle) * shift);
        }
      }
      if (box.physicalTexture) {
        const uv = geometry.getAttribute("uv");
        const dimensions = [[box.d, box.h], [box.d, box.h], [box.w, box.d], [box.w, box.d], [box.w, box.h], [box.w, box.h]];
        const sampleW = Number(box.sampleWidth) > 0 ? Number(box.sampleWidth) : 300;
        const sampleH = Number(box.sampleHeight) > 0 ? Number(box.sampleHeight) : 300;
        for (let i = 0; i < uv.count; i++) {
          const [w, h] = dimensions[Math.floor(i / 4)];
          const u = uv.getX(i) * w, v = uv.getY(i) * h;
          uv.setXY(i, box.rotateGrain ? -v / sampleW : u / sampleW, box.rotateGrain ? u / sampleH : v / sampleH);
        }
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = !box.architecture && !box.led;
      mesh.receiveShadow = true;
      mesh.userData.moduleId = box.moduleId;
      mesh.position.set(box.x + box.w / 2, box.y + box.h / 2, box.z + box.d / 2);
      mesh.rotation.y = box.angle || 0;
      group.add(mesh);
      if (box.motion) {
        const { angle, span, hinge } = box.motion;
        const axis = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
        const outward = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
        const parts = [];
        if (profile) {
          const { direction = 1 } = box.motion;
          const sign = -(hinge || -1);
          const stock = Math.abs(axis.z) > .5 ? box.w : box.d;
          const finish = Object.hasOwn(HANDLE_FINISHES, box.motion.handleFinish) ? HANDLE_FINISHES[box.motion.handleFinish] : null;
          const metal = new THREE.MeshStandardMaterial({ color: finish?.color || "#687173", metalness: .55, roughness: finish?.roughness ?? .34 });
          const tip = box.motion.profile === "C" ? [allowance / 2 - 2, 4, stock, 0] :
            [allowance / 2 - 2, 4, stock / 2, stock / 4];
          for (const [offset, strip, reach, normal] of [[0, allowance, 1.5, -stock / 2], [-allowance / 2 + 1, 2, stock, 0], tip]) {
            const piece = new THREE.Mesh(new THREE.BoxGeometry(horizontalProfile ? span : strip, horizontalProfile ? strip : box.h, reach), metal);
            if (horizontalProfile) piece.position.y = (topProfile ? 1 : -1) * (box.h / 2 - allowance / 2 + offset);
            else piece.position.addScaledVector(axis, sign * (span / 2 - allowance / 2 + offset));
            piece.position.addScaledVector(outward, direction * normal);
            piece.rotation.y = angle;
            piece.castShadow = true;
            mesh.add(piece);
          }
        } else if (["manija", "manijon"].includes(box.motion.hardware)) {
          const bar = box.motion.hardware === "manijon";
          const short = Math.min(96, span * .54);
          const door = box.motion.kind === "door";
          const verticalHandle = bar && door && !box.motion.lift;
          const width = verticalHandle ? 12 : short;
          const height = verticalHandle ? Math.min(440, box.h * .7) : 12;
          const depth = bar ? 20 : 4;
          const toward = box.motion.direction || 1;
          const handle = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth),
            new THREE.MeshStandardMaterial({ color: HANDLE_FINISHES[box.motion.handleFinish]?.color || "#565d5f", metalness: .65, roughness: .38 }));
          const x = door && !box.motion.lift ? -(hinge || -1) * Math.max(0, span / 2 - (verticalHandle ? 35 : short / 2 + 24)) : 0;
          handle.position.addScaledVector(axis, x).addScaledVector(outward, toward * ((Math.abs(axis.z) > .5 ? box.w : box.d) + depth) / 2);
          if (box.motion.lift) handle.position.y = -box.h / 2 + 32;
          handle.rotation.y = angle;
          handle.castShadow = true;
          mesh.add(handle);
        }
        if (box.motion.kind === "drawer") {
          const span = box.motion.boxSpan ?? box.motion.span;
          const depth = box.motion.travel, side = 12, height = box.motion.boxHeight ?? Math.max(10, box.h * .68);
          const tray = [
            [-span / 2 + side, -box.h / 2 + height / 2, depth / 2, side, height, depth],
            [span / 2 - side, -box.h / 2 + height / 2, depth / 2, side, height, depth],
            [0, -box.h / 2 + height / 2, depth - side, span - side * 3, height, side],
            [0, -box.h / 2 + side / 2, depth / 2, span - side * 3, side, depth]
          ];
          const fixtures = tray.map(p => [...p, "#eee9df"]);
          if (box.motion.accessory === "spice") fixtures.push(...tray.map(([x, y, z, w, h, d]) =>
            [x, y + box.h * .55, z, w, h, d, "#eee9df"]));
          if (box.motion.accessory === "bin" && box.motion.showBin) {
            const bin = Math.max(30, Math.min(span - 60, depth - 40));
            fixtures.push([0, -box.h / 2 + 160, depth / 2, bin, 300, bin, "#58625d"]);
            fixtures.push([0, -box.h / 2 + 315, depth / 2, bin + 8, 12, bin + 8, "#38433d"]);
          }
          for (const [x, y, z, w, h, d, color] of fixtures) {
            if (w <= 0) continue;
            const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }));
            part.position.copy(mesh.position).addScaledVector(axis, x).addScaledVector(outward, -z * box.motion.direction);
            part.position.y += y;
            part.rotation.y = angle;
            part.userData.moduleId = box.moduleId;
            group.add(part);
            parts.push({ part, rest: part.position.clone() });
          }
        }
        const id = JSON.stringify([box.moduleId, box.motion.kind, box.x, box.y, box.z, box.w, box.h, box.d]);
        const saved = frontStates.current.get(id);
        const initial = openRef.current ? box.motion.groupOpening ?? 1 : 0;
        const pivot = mesh.position.clone();
        if (box.motion.lift) pivot.y += box.h / 2;
        else pivot.addScaledVector(axis, (hinge || 0) * span / 2);
        moving.push({ id, mesh, parts, rest: mesh.position.clone(), axis, outward, pivot, height: box.h, value: saved?.value ?? initial, target: saved?.target ?? initial, ...box.motion });
      }
    }
    const lit = lighting !== "off";
    scene.add(group, new THREE.HemisphereLight("#ffffff", "#ffffff", 1.05));
    const tone = lighting === "cold" ? "#d6e9ff" : "#ffd4a4";
    const key = new THREE.DirectionalLight("#ffffff", 1.65);
    key.position.set(3000, 5000, 4000);
    scene.add(key);
    const fill = new THREE.DirectionalLight("#ffffff", .55);
    fill.position.set(-2400, 1800, 1500);
    scene.add(fill);
    if (lit) for (const light of lights.slice(0, 32)) {
      const { position, intensity, down } = Array.isArray(light) ? { position: light } : light;
      const bulb = down ? new THREE.SpotLight(tone, intensity, 2600, Math.PI / 3, .6, 2)
        : new THREE.PointLight(tone, intensity || 1800000, intensity ? 1300 : 4500, 2);
      bulb.position.set(...position);
      scene.add(bulb);
      if (down) {
        bulb.target.position.set(position[0], position[1] - 600, position[2]);
        scene.add(bulb.target);
      }
    }
    const bounds = new THREE.Box3().setFromObject(group);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const distance = Math.max(600, size.length());
    key.target.position.copy(center);
    key.position.copy(center).add(new THREE.Vector3(distance * .4, distance * .85, distance * .55));
    key.castShadow = !photoUrl;
    const mapSize = quality ? Math.min(3072, renderer.capabilities.maxTextureSize) : 1024;
    key.shadow.mapSize.set(mapSize, mapSize);
    Object.assign(key.shadow.camera, { left: -distance / 2, right: distance / 2, top: distance / 2, bottom: -distance / 2, near: 1, far: distance * 3 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = 3;
    key.shadow.bias = -0.00012;
    scene.add(key.target);
    const camera = new THREE.PerspectiveCamera(42, 1, 1, distance * 30);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enabled = !photoUrl;
    orbit.minDistance = Math.max(20, distance * .02);
    orbit.maxDistance = distance * 24;
    const setPan = enabled => {
      orbit.mouseButtons.LEFT = enabled ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
      orbit.touches.ONE = enabled ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    };
    setPan(panMode);
    const anchors = dimensions.flatMap(({ id }) => {
      const parts = boxes.filter(box => box.moduleId === id);
      if (!parts.length) return [];
      const bounds = new THREE.Box3();
      for (const box of parts) {
        bounds.expandByPoint(new THREE.Vector3(box.x, box.y, box.z));
        bounds.expandByPoint(new THREE.Vector3(box.x + box.w, box.y + box.h, box.z + box.d));
      }
      const anchor = bounds.getCenter(new THREE.Vector3());
      anchor.y = bounds.max.y + 35;
      return [[id, anchor]];
    });
    const projected = new THREE.Vector3();
    const render = () => {
      renderer.render(scene, camera);
      for (const [id, anchor] of anchors) {
        const label = dimensionLabels.current.get(id);
        if (!label) continue;
        projected.copy(anchor).project(camera);
        label.hidden = Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1 || Math.abs(projected.z) > 1;
        label.style.left = `${(projected.x + 1) * 50}%`;
        label.style.top = `${(1 - projected.y) * 50}%`;
      }
    };
    let transform;
    let axisDrag = false;
    function selectPanel(id) {
      if (!transform) return;
      const mesh = group.children.find(item => item.userData.moduleId === id);
      if (mesh) transform.attach(mesh);
      else transform.detach();
      render();
    }
    if (editable) {
      transform = new TransformControls(camera, renderer.domElement);
      transform.showXY = transform.showXZ = transform.showYZ = transform.showXYZ = false;
      scene.add(transform.getHelper());
      transform.addEventListener("change", render);
      transform.addEventListener("dragging-changed", event => { orbit.enabled = !event.value; });
      transform.addEventListener("mouseDown", () => { axisDrag = true; });
      transform.addEventListener("mouseUp", () => {
        const axis = transform.axis?.toLowerCase();
        const mesh = transform.object;
        const box = boxes.find(item => item.moduleId === mesh?.userData.moduleId);
        const half = { x: box?.w / 2, y: box?.h / 2, z: box?.d / 2 };
        if (box && ["x", "y", "z"].includes(axis)) modeRef.current.onMovePanel?.(box.moduleId, axis, mesh.position[axis] - half[axis]);
      });
      selectPanel(modeRef.current.selectedPanelId);
    }
    orbit.addEventListener("change", render);
    const view = mode => {
      const aspect = host.clientWidth / Math.max(1, host.clientHeight);
      const d = distance * 1.55 / Math.min(1, aspect);
      const hasSideWall = boxes.some(box => box.architecture && box.w < box.d && box.h > box.w);
      const directions = { front: [0, 0, 1], top: [0, 1, .001], side: [1, 0, 0], left: [-1, 0, 0], back: [0, 0, -1], perspective: [hasSideWall && !leftWall ? -1 : 1, .72, 1.35],
        photo: photoWall === "lateral" ? [leftWall ? 1 : -1, 0, 0] : [0, 0, 1] };
      const direction = new THREE.Vector3(...directions[mode]).normalize();
      if (mode === "photo") {
        const { yaw, pitch, fov } = alignmentRef.current;
        direction.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(yaw));
        const axis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
        direction.applyAxisAngle(axis, THREE.MathUtils.degToRad(-pitch));
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.position.copy(center).add(direction.multiplyScalar(d));
      orbit.target.copy(center);
      orbit.update();
      render();
    };
    let frame;
    const vertical = new THREE.Vector3(0, 1, 0);
    function pose() {
      for (const item of moving) {
        const value = item.value;
        if (item.kind === "drawer") {
          const offset = value * item.travel * item.direction;
          item.mesh.position.copy(item.rest).addScaledVector(item.outward, offset);
          for (const { part, rest } of item.parts) part.position.copy(rest).addScaledVector(item.outward, offset);
        }
        else if (item.foldLeaf === "lower") {
          const upperAngle = -value * Math.PI / 2;
          const lowerAngle = value * Math.PI / 3;
          const joint = item.pivot.clone().addScaledVector(vertical, item.height + item.foldGap)
            .add(new THREE.Vector3(0, -item.height - item.foldGap / 2, 0).applyAxisAngle(item.axis, upperAngle));
          item.mesh.position.copy(joint)
            .add(new THREE.Vector3(0, -(item.height + item.foldGap) / 2, 0).applyAxisAngle(item.axis, lowerAngle));
          item.mesh.quaternion.setFromAxisAngle(item.axis, lowerAngle);
        } else if (item.lift) {
          const angle = -value * item.direction * Math.PI / 2;
          item.mesh.position.copy(item.rest).sub(item.pivot).applyAxisAngle(item.axis, angle).add(item.pivot);
          item.mesh.quaternion.setFromAxisAngle(item.axis, angle);
        } else {
          const angle = value * item.hinge * item.direction * Math.PI / 2;
          item.mesh.position.copy(item.rest).sub(item.pivot).applyAxisAngle(vertical, angle).add(item.pivot);
          item.mesh.rotation.y = angle;
        }
      }
      render();
    }
    function animate(open, only) {
      if (open !== undefined) for (const item of moving) {
        if (!only || only === item || (only.foldGroup && only.foldGroup === item.foldGroup)) {
          item.target = open ? (only ? 1 : item.groupOpening ?? 1) : 0;
        }
      }
      cancelAnimationFrame(frame);
      const start = performance.now(), initial = moving.map(item => item.value);
      const tick = now => {
        const t = Math.min(1, (now - start) / 380);
        moving.forEach((item, i) => { item.value = initial[i] + (item.target - initial[i]) * (t * t * (3 - 2 * t)); });
        pose();
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    const canvas = renderer.domElement;
    const updateTouchMode = () => { canvas.style.touchAction = touchOrbitRef.current ? "none" : "pan-y"; };
    const leaveTouchForPage = event => {
      if (event.pointerType === "touch" && !touchOrbitRef.current) event.stopImmediatePropagation();
    };
    updateTouchMode();
    const ray = new THREE.Raycaster();
    const pointers = new Set();
    let down = null;
    const press = event => {
      if (!transform?.dragging) axisDrag = false;
      pointers.add(event.pointerId);
      down = pointers.size === 1 && event.button === 0
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    };
    const move = event => {
      if (down?.id === event.pointerId && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down = null;
    };
    const cancel = event => { pointers.delete(event.pointerId); down = null; };
    const release = event => {
      move(event);
      const tap = down?.id === event.pointerId && pointers.size === 1 && event.button === 0;
      cancel(event);
      if (!tap || photoUrl || axisDrag) return;
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
      let hit = ray.intersectObjects(group.children, true)[0]?.object;
      if (hit?.parent?.isMesh) hit = hit.parent;
      if (modeRef.current.finishMode) {
        if (hit?.userData.moduleId) modeRef.current.onSelectModule?.(hit.userData.moduleId);
        return;
      }
      const item = moving.find(entry => entry.mesh === hit || entry.parts.some(({ part }) => part === hit));
      if (item) animate(!item.target, item);
      else if (hit?.userData.moduleId) modeRef.current.onSelectModule?.(hit.userData.moduleId);
    };
    canvas.addEventListener("pointerdown", press, true);
    canvas.addEventListener("pointerdown", leaveTouchForPage, true);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", cancel);
    canvas.addEventListener("lostpointercapture", cancel);
    function captureRender() {
      const source = renderer.domElement;
      const canvas = document.createElement("canvas");
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      const ratio = renderer.getPixelRatio();
      const exportRatio = quality ? Math.min(3840 / Math.max(width, height), 3) : ratio;
      try {
        renderer.setPixelRatio(exportRatio);
        renderer.setSize(width, height, false);
        render();
        canvas.width = source.width;
        canvas.height = source.height;
        canvas.getContext("2d").drawImage(source, 0, 0);
        return canvas;
      } finally {
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        render();
      }
    }
    const zoom = factor => {
      const offset = camera.position.clone().sub(orbit.target);
      offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, orbit.minDistance, orbit.maxDistance));
      camera.position.copy(orbit.target).add(offset);
      orbit.update();
      render();
    };
    function toggleCutlery() {
      const trays = moving.filter(item => item.internalDrawer);
      const open = trays.some(item => !item.target);
      for (const tray of trays) tray.target = open ? 1 : 0;
      animate();
    }
    controlsRef.current = { view, zoom, setPan, render, animate, toggleCutlery, captureRender, selectPanel, updateTouchMode, canvas: renderer.domElement };
    const resize = new ResizeObserver(() => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (photoUrl) view("photo");
      else render();
    });
    resize.observe(host);
    view(photoUrl ? "photo" : "perspective");
    if (!photoUrl && cameraState.current) {
      camera.position.copy(cameraState.current.position);
      orbit.target.copy(cameraState.current.target);
      orbit.update();
    }
    pose();
    if (moving.some(item => item.value !== item.target)) animate();
    return () => {
      active = false;
      frontStates.current = new Map(moving.map(({ id, value, target }) => [id, { value, target }]));
      if (!photoUrl) cameraState.current = { position: camera.position.clone(), target: orbit.target.clone() };
      cancelAnimationFrame(frame);
      canvas.removeEventListener("pointerdown", press, true);
      canvas.removeEventListener("pointerdown", leaveTouchForPage, true);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("lostpointercapture", cancel);
      controlsRef.current = null;
      resize.disconnect();
      transform?.dispose();
      orbit.dispose();
      group.traverse(mesh => { if (mesh.isMesh) { mesh.geometry.dispose(); mesh.material.dispose(); } });
      textures.forEach(({ texture }) => texture.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [boxes, lights, lighting, photoUrl, photoWall, leftWall, quality, editable, dimensions]);

  useEffect(() => {
    controlsRef.current?.selectPanel(selectedPanelId);
  }, [selectedPanelId]);

  useEffect(() => {
    controlsRef.current?.updateTouchMode();
  }, [touchOrbit]);

  useEffect(() => {
    if (photoUrl) controlsRef.current?.view("photo");
  }, [photoUrl, alignment.yaw, alignment.pitch, alignment.fov]);

  function changeAlignment(key, value) {
    const next = { ...alignment, [key]: Number(value) };
    setAlignment(next);
    try { localStorage.setItem(alignmentKey, JSON.stringify(next)); } catch {}
  }

  async function captureComposition() {
    const view = controlsRef.current;
    if (!view || !photoUrl) throw new Error("La vista sobre foto todavía no está lista.");
      const background = new Image();
      background.src = photoUrl;
      await background.decode();
      if (view !== controlsRef.current) throw new Error("La vista cambió durante la captura.");
      const canvas = document.createElement("canvas");
      const { width, height } = view.canvas;
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      const fit = Math.min(width / background.naturalWidth, height / background.naturalHeight);
      const photoWidth = background.naturalWidth * fit;
      const photoHeight = background.naturalHeight * fit;
      context.fillStyle = "#242b27";
      context.fillRect(0, 0, width, height);
      context.drawImage(background, (width - photoWidth) / 2, (height - photoHeight) / 2, photoWidth, photoHeight);
      const { x, y, scale } = alignmentRef.current;
      view.render();
      context.drawImage(view.canvas, width * (x / 100 + (1 - scale / 100) / 2),
        height * (y / 100 + (1 - scale / 100) / 2), width * scale / 100, height * scale / 100);
      return { canvas, background };
  }

  function reducedJpeg(source, width, height) {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1400 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", .85);
  }

  async function generatePhotoRender() {
    if (generating || !onGeneratePhoto) return;
    setGenerating(true);
    setCaptureStatus("");
    try {
      const { canvas, background } = await captureComposition();
      const result = await onGeneratePhoto({
        original: reducedJpeg(background, background.naturalWidth, background.naturalHeight),
        composition: reducedJpeg(canvas, canvas.width, canvas.height)
      });
      setPhotoRender(result.dataUrl);
    } catch (error) {
      setCaptureStatus(error.message || "No se pudo generar el render.");
    } finally {
      setGenerating(false);
    }
  }

  async function downloadComposition() {
    setCaptureStatus("");
    try {
      let canvas;
      if (photoUrl) ({ canvas } = await captureComposition());
      else {
        const view = controlsRef.current;
        if (!view) throw new Error("La vista todavia no esta lista.");
        canvas = view.captureRender();
      }
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("No se pudo exportar la composicion");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = photoUrl ? "imperio-composicion-ambiente.png" : "imperio-render.png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setCaptureStatus("No se pudo descargar la composición.");
    }
  }

  return <>
    {photoUrl ? <div className="form-grid compact-form-grid">
      {[["x", "Horizontal", -75, 75], ["y", "Vertical", -75, 75], ["scale", "Escala", 25, 300],
        ["yaw", "Giro", -85, 85], ["pitch", "Inclinación", -60, 60], ["fov", "Campo visual", 20, 85]].map(([key, label, min, max]) =>
        <label key={key}>{label}<input type="range" min={min} max={max} value={alignment[key]} onChange={event => changeAlignment(key, event.target.value)} /></label>
      )}
      <button type="button" className="secondary" disabled={failed} onClick={downloadComposition}>Descargar composición</button>
      {onGeneratePhoto ? <button type="button" disabled={failed || generating} onClick={generatePhotoRender}>
        {generating ? "Generando…" : "Enviar foto a OpenAI y generar render"}
      </button> : null}
      {captureStatus ? <p role="status">{captureStatus}</p> : null}
    </div> : <div className="page-head-actions room-scene-toolstrip">
      <button type="button" className="secondary compact-toggle" aria-pressed={touchOrbit}
        onClick={() => setTouchOrbit(value => !value)}>Gestos 3D</button>
      <button type="button" className="secondary compact-toggle" aria-pressed={quality}
        onClick={() => setQuality(value => !value)}>Alta calidad</button>
      <button type="button" className="secondary" disabled={failed} onClick={downloadComposition}>Descargar imagen</button>
      <button type="button" className="secondary compact-toggle" aria-pressed={panMode} disabled={failed} onClick={() => {
        controlsRef.current?.setPan(!panMode);
        if (!panMode) setTouchOrbit(true);
        setPanMode(!panMode);
      }}>Desplazar</button>
      <button type="button" className="secondary" aria-label="Acercar 3D" title="Acercar" disabled={failed} onClick={() => controlsRef.current?.zoom(.8)}>+</button>
      <button type="button" className="secondary" aria-label="Alejar 3D" title="Alejar" disabled={failed} onClick={() => controlsRef.current?.zoom(1.25)}>−</button>
      {[["front", "Frente"], ["top", "Planta"], ["left", "Izquierda"], ["side", "Derecha"], ["back", "Atrás"], ["perspective", "Perspectiva"]].map(([mode, label]) =>
          <button key={mode} type="button" className="secondary" disabled={failed} onClick={() => controlsRef.current?.view(mode)}>{label}</button>
      )}
      {boxes.some(box => box.motion) && <button type="button" className="secondary room-front-toggle" aria-pressed={frontsOpen} disabled={failed} onClick={() => {
        openRef.current = !openRef.current;
        setFrontsOpen(openRef.current);
        controlsRef.current?.animate(openRef.current);
      }}><span aria-hidden="true" className="room-front-label-size">Cerrar puertas y cajones</span>
        <span>{frontsOpen ? "Cerrar puertas y cajones" : "Abrir puertas y cajones"}</span></button>}
      {frontsOpen && boxes.some(box => box.motion?.internalDrawer) &&
        <button type="button" className="secondary" disabled={failed} onClick={() => controlsRef.current?.toggleCutlery()}>Cubierteros ocultos</button>}
    </div>}
    {!photoUrl && captureStatus ? <p role="status">{captureStatus}</p> : null}
    {failed ? <p role="status">Este navegador no pudo iniciar WebGL.</p> : null}
    <div ref={viewport} className={photoUrl ? "room-scene-viewport room-scene-photo" : "room-scene-viewport"}
      style={photoUrl ? { backgroundImage: `url("${photoUrl}")`, "--photo-x": `${alignment.x}%`, "--photo-y": `${alignment.y}%`, "--photo-scale": alignment.scale / 100 } : undefined}
      aria-label="Vista 3D del ambiente" hidden={failed}>
      {dimensions.map(({ id, label }) => <span className="room-dimension-label" key={id}
        ref={element => { if (element) dimensionLabels.current.set(id, element); else dimensionLabels.current.delete(id); }}>{label}</span>)}
    </div>
    {photoRender ? <img className="room-photo-render" src={photoRender} alt="Render realista del ambiente" /> : null}
  </>;
}
