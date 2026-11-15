import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { photoAlignmentKey, readPhotoAlignment } from "./engine/surveyPhotos.js";

export default function RoomScene({ boxes, photoId, photoUrl, photoWall, photoAlignment, leftWall, onGeneratePhoto }) {
  const viewport = useRef(null);
  const controlsRef = useRef(null);
  const [failed, setFailed] = useState(false);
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
    if (!photoUrl) scene.background = new THREE.Color("#e9eeec");
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: Boolean(photoUrl) });
    } catch {
      setFailed(true);
      return undefined;
    }
    setFailed(false);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.appendChild(renderer.domElement);
    const group = new THREE.Group();
    const textures = new Map();
    const loader = new THREE.TextureLoader();
    let active = true;
    for (const box of boxes) {
      if (photoUrl && box.architecture) continue;
      const material = new THREE.MeshStandardMaterial({ color: box.color || "#ffffff" });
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
          textures.set(box.texture, entry);
        }
        textures.get(box.texture).materials.push(material);
      }
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(box.w, box.h, box.d),
        material
      );
      mesh.position.set(box.x + box.w / 2, box.y + box.h / 2, box.z + box.d / 2);
      mesh.rotation.y = box.angle || 0;
      group.add(mesh);
    }
    scene.add(group, new THREE.HemisphereLight("#ffffff", "#8c8075", 2));
    const key = new THREE.DirectionalLight("#fff2de", 2.2);
    key.position.set(3000, 5000, 4000);
    scene.add(key);
    const bounds = new THREE.Box3().setFromObject(group);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const distance = Math.max(600, size.length());
    const camera = new THREE.PerspectiveCamera(42, 1, 1, distance * 30);
    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enabled = !photoUrl;
    const render = () => renderer.render(scene, camera);
    orbit.addEventListener("change", render);
    const view = mode => {
      const aspect = host.clientWidth / Math.max(1, host.clientHeight);
      const d = distance * 1.55 / Math.min(1, aspect);
      const directions = { front: [0, 0, 1], top: [0, 1, .001], perspective: [1, .72, 1.35],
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
    controlsRef.current = { view, render, canvas: renderer.domElement };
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
    return () => {
      active = false;
      controlsRef.current = null;
      resize.disconnect();
      orbit.dispose();
      group.children.forEach(mesh => { mesh.geometry.dispose(); mesh.material.dispose(); });
      textures.forEach(({ texture }) => texture.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [boxes, photoUrl, photoWall, leftWall]);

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
      const { canvas } = await captureComposition();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("No se pudo exportar la composicion");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "imperio-composicion-ambiente.png";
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
    </div> : <div className="page-head-actions">
      {[["front", "Frente"], ["top", "Planta"], ["perspective", "Perspectiva"]].map(([mode, label]) =>
        <button key={mode} type="button" className="secondary" disabled={failed} onClick={() => controlsRef.current?.view(mode)}>{label}</button>
      )}
    </div>}
    {failed ? <p role="status">Este navegador no pudo iniciar WebGL.</p> : null}
    <div ref={viewport} className={photoUrl ? "room-scene-viewport room-scene-photo" : "room-scene-viewport"}
      style={photoUrl ? { backgroundImage: `url("${photoUrl}")`, "--photo-x": `${alignment.x}%`, "--photo-y": `${alignment.y}%`, "--photo-scale": alignment.scale / 100 } : undefined}
      aria-label="Vista 3D del ambiente" hidden={failed} />
    {photoRender ? <img className="room-photo-render" src={photoRender} alt="Render realista del ambiente" /> : null}
  </>;
}
