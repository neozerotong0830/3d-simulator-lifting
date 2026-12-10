import React, { useMemo } from 'react';
import * as THREE from 'three';

interface LatticeTruss3DProps {
  length: number;
  width: number;
  chordColor: string;
  lacingColor: string;
  envelopeColor?: string;
  showEnvelope?: boolean;
  taperEnds?: boolean;
}

/**
 * Procedural 3D 4-chord cross-braced lattice boom/jib centered at X in [0, length],
 * Y in [-width/2, +width/2], Z in [-width/2, +width/2].
 */
export const LatticeTruss3D: React.FC<LatticeTruss3DProps> = ({
  length,
  width,
  chordColor,
  lacingColor,
  envelopeColor,
  showEnvelope = false,
  taperEnds = true,
}) => {
  const { chordGeometries, lacingGeometry } = useMemo(() => {
    const hw = width / 2;
    const bayLen = Math.max(1.1, width * 0.95);
    const numBays = Math.max(3, Math.round(length / bayLen));
    const step = length / numBays;

    const profileAt = (x: number): number => {
      if (!taperEnds || length < 5) return hw;
      const footLen = Math.min(2.4, length * 0.16);
      const tipLen = Math.min(2.0, length * 0.13);
      if (x < footLen) {
        const t = x / footLen;
        return hw * (0.38 + 0.62 * t);
      }
      if (x > length - tipLen) {
        const t = (length - x) / tipLen;
        return hw * (0.44 + 0.56 * t);
      }
      return hw;
    };

    const signs: [number, number][] = [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ];

    const chordRadius = Math.max(0.032, width * 0.042);
    const chords: THREE.BufferGeometry[] = signs.map(([sy, sz]) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= numBays; i++) {
        const x = i * step;
        const h = profileAt(x);
        pts.push(new THREE.Vector3(x, sy * h, sz * h));
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.02);
      return new THREE.TubeGeometry(curve, numBays * 2, chordRadius, 6, false);
    });

    const positions: number[] = [];
    const pushSeg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      positions.push(ax, ay, az, bx, by, bz);
    };

    for (let i = 0; i <= numBays; i++) {
      const x0 = i * step;
      const h0 = profileAt(x0);
      pushSeg(x0, h0, h0, x0, h0, -h0);
      pushSeg(x0, h0, -h0, x0, -h0, -h0);
      pushSeg(x0, -h0, -h0, x0, -h0, h0);
      pushSeg(x0, -h0, h0, x0, h0, h0);

      if (i < numBays) {
        const x1 = (i + 1) * step;
        const h1 = profileAt(x1);
        const even = i % 2 === 0;

        if (even) pushSeg(x0, h0, -h0, x1, h1, h1);
        else pushSeg(x0, h0, h0, x1, h1, -h1);

        if (even) pushSeg(x0, -h0, h0, x1, -h1, -h1);
        else pushSeg(x0, -h0, -h0, x1, -h1, h1);

        if (even) pushSeg(x0, -h0, h0, x1, h1, h1);
        else pushSeg(x0, h0, h0, x1, -h1, h1);

        if (even) pushSeg(x0, -h0, -h0, x1, h1, -h1);
        else pushSeg(x0, h0, -h0, x1, -h1, -h1);
      }
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

    return { chordGeometries: chords, lacingGeometry: lineGeo };
  }, [length, width, taperEnds]);

  return (
    <group>
      {chordGeometries.map((geo, idx) => (
        <mesh key={idx} geometry={geo}>
          <meshStandardMaterial color={chordColor} metalness={0.25} roughness={0.6} />
        </mesh>
      ))}
      <lineSegments geometry={lacingGeometry}>
        <lineBasicMaterial color={lacingColor} transparent opacity={0.9} />
      </lineSegments>

      {/* Boom tip sheave wheel */}
      <mesh position={[length, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[width * 0.28, width * 0.28, width * 0.35, 16]} />
        <meshStandardMaterial color={chordColor} metalness={0.35} roughness={0.5} />
      </mesh>

      {/* True section envelope translucent box */}
      {showEnvelope && (
        <mesh position={[length / 2, 0, 0]}>
          <boxGeometry args={[length, width, width]} />
          <meshBasicMaterial
            color={envelopeColor ?? chordColor}
            transparent
            opacity={0.05}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
};
