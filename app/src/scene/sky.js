// 天空與遠山：一整圈的實景風格全景圖貼在大圓筒上，再高的地方用漸層圓頂接起來。
import * as THREE from 'three';
import { photoTex } from './assets.js';

const R = 420;
const HAZE = 0xc9dbe0; // 遠處的霧，和全景圖山邊的顏色接近

export function createSky(scene) {
  const tex = photoTex('sky.jpg');
  tex.wrapS = THREE.RepeatWrapping;
  const H = (Math.PI * 2 * R) / 4; // 全景圖比例 4:1
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 48, 1, true), mat);
  wall.position.y = H * 0.5 - H * 0.17; // 地平線在圖的下方約 1/6
  wall.renderOrder = -10;
  // 圓筒上緣以上：圓頂，顏色取全景圖頂端的藍
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.35, 24, 12),
    new THREE.MeshBasicMaterial({ color: 0x2f7cc4, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
  );
  dome.renderOrder = -11;
  const sky = new THREE.Group();
  sky.add(dome, wall);
  sky.userData.noPick = true;
  scene.add(sky);
  scene.fog = new THREE.Fog(HAZE, 150, 520);
  return sky;
}
