import { Canvas, useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import type { Group, MeshStandardMaterial, PointLight } from 'three'

const sparks = Array.from({ length: 18 }, (_, i) => ({
  angle: i * 2.39996, speed: .65 + (i % 5) * .22, lift: .7 + (i % 4) * .28,
  color: ['#e7fa9e', '#e7ccff', '#ffd6ac'][i % 3],
}))

function GiftModel({ opening }: { opening: boolean }) {
  const parcel = useRef<Group>(null)
  const lid = useRef<Group>(null)
  const particles = useRef<Group>(null)
  const light = useRef<PointLight>(null)
  const innerGlow = useRef<MeshStandardMaterial>(null)
  const progress = useRef(0)
  useFrame(({ clock }, delta) => {
    if (!parcel.current || !lid.current || !particles.current || !light.current || !innerGlow.current) return
    const time = clock.elapsedTime
    if (opening) progress.current = Math.min(progress.current + delta, 2.6)
    const t = progress.current
    const pop = Math.max(0, Math.min(1, (t - .56) / .95))
    const lift = 1 - (1 - pop) ** 3
    parcel.current.position.y = Math.sin(time * 1.65) * .12 - .25 + Math.sin(t * 3) * .17
    parcel.current.rotation.y = -.48 + Math.sin(time * .65) * .16 + Math.min(t, 1) * 2.5
    parcel.current.rotation.z = Math.sin(t * 18) * Math.max(0, .54 - t) * .21 + .05
    lid.current.position.y = .68 + lift * 1.04
    lid.current.position.x = lift * .3
    lid.current.rotation.z = lift * .68
    lid.current.rotation.x = lift * -.62
    particles.current.visible = pop > 0
    const glow = Math.sin(Math.PI * Math.min(pop, .78))
    light.current.intensity = glow * 14
    innerGlow.current.emissiveIntensity = glow * 2.4
    particles.current.children.forEach((star, i) => {
      const { angle, speed, lift } = sparks[i]
      star.position.set(Math.cos(angle) * pop * speed * 1.7, .65 + lift * pop * 1.45, Math.sin(angle) * pop * speed * 1.7)
      star.scale.setScalar(Math.sin(Math.PI * Math.min(.96, pop)) * .9)
    })
  })

  return <>
    <ambientLight intensity={1.8} color="#f0ddff" />
    <directionalLight position={[3, 5, 6]} intensity={3.5} color="#fff4e1" />
    <directionalLight position={[-4, 1, -3]} intensity={2.8} color="#c6a9ff" />
    <pointLight ref={light} position={[0, .7, .8]} intensity={0} color="#e7fa9e" distance={12} />
    <group ref={parcel}>
      {[-1, 1].map(side => <group key={side}>
        <mesh position={[0, -.12, side * .776]}>
          <boxGeometry args={[1.8, 1.4, .098]} /><meshStandardMaterial color="#8539c2" roughness={.35} metalness={.2} />
        </mesh>
        <mesh position={[side * .851, -.12, 0]}>
          <boxGeometry args={[.098, 1.4, 1.454]} /><meshStandardMaterial color="#8539c2" roughness={.35} metalness={.2} />
        </mesh>
        <mesh position={[0, -.12, side * .829]}>
          <boxGeometry args={[.27, 1.4, .013]} /><meshStandardMaterial color="#d3ef75" roughness={.29} />
        </mesh>
        <mesh position={[side * .904, -.12, 0]}>
          <boxGeometry args={[.013, 1.4, .27]} /><meshStandardMaterial color="#d3ef75" roughness={.29} />
        </mesh>
      </group>)}
      <mesh position={[0, -.765, 0]}><boxGeometry args={[1.8, .11, 1.65]} /><meshStandardMaterial color="#63379e" /></mesh>
      <mesh position={[0, -.6, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.56, 1.37]} /><meshStandardMaterial ref={innerGlow} color="#7b4ca7" emissive="#dded9e" emissiveIntensity={0} />
      </mesh>
      <group ref={lid} position={[0, .68, 0]}>
        <mesh><boxGeometry args={[1.94, .29, 1.79]} /><meshStandardMaterial color="#ba7eea" roughness={.26} metalness={.2} /></mesh>
        <mesh><boxGeometry args={[.3, .302, 1.816]} /><meshStandardMaterial color="#dfef91" roughness={.3} /></mesh>
        <mesh><boxGeometry args={[1.966, .302, .3]} /><meshStandardMaterial color="#dfef91" roughness={.3} /></mesh>
        {[-1, 1].map(side => <mesh key={side} position={[side * .31, .315, 0]} rotation={[.14, 0, side * -.48]} scale={[1.2, .66, 1]}>
          <torusGeometry args={[.275, .075, 10, 28]} /><meshStandardMaterial color="#e7fa9e" roughness={.25} />
        </mesh>)}
        <mesh position={[0, .205, .02]}><sphereGeometry args={[.16, 16, 12]} /><meshStandardMaterial color="#f8f6c2" /></mesh>
      </group>
    </group>
    <group ref={particles} visible={false}>
      {sparks.map((spark, i) => <mesh key={i} rotation={[i, i * .42, .2]}><octahedronGeometry args={[i % 4 === 0 ? .13 : .085, 0]} /><meshBasicMaterial color={spark.color} /></mesh>)}
    </group>
  </>
}

export default function RevealGift({ opening, ready }: { opening: boolean; ready: () => void }) {
  return <Canvas aria-hidden="true" dpr={[1, 1.35]} gl={{ antialias: true, alpha: true }} camera={{ position: [0, 1.72, 5.2], fov: 43 }}
    onCreated={ready} fallback={null}><GiftModel opening={opening} /></Canvas>
}
