import React, { useEffect, useRef, useState } from 'react';
import Matter from 'matter-js';
import './style.css';

/**
 * Realistic Hill Climb Race Car Specification
 */
const VEHICLE_SPEC = {
  id: 'climber',
  name: 'Hill Climber 4x4',
  type: 'Electric Blue Off-Roader',
  color: '#0284c7',
  gradientTop: '#38bdf8',
  gradientMid: '#0284c7',
  gradientBot: '#0369a1',
  accentColor: '#fbbf24',
  helmetColor: '#2563eb',
  chassisWidth: 144,
  chassisHeight: 34,
  wheelRadius: 33,
  springStiffness: 0.16,
  springDamping: 0.22,
  springLength: 28,
  density: 0.003,
  wheelFriction: 1.9,
  torqueMult: 1.15,
  maxVelMult: 1.15,
};

const Home = () => {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const speedTextRef = useRef(null);
  const distTextRef = useRef(null);
  const nitroFillRef = useRef(null);

  const [gameState, setGameState] = useState('playing'); // 'playing', 'crashed', 'won'
  const [isMuted, setIsMuted] = useState(false);
  const [currentLevel, setCurrentLevel] = useState(1);

  const totalLevels = 5;

  // Web Audio Context References
  const audioCtxRef = useRef(null);
  const engineNodesRef = useRef(null);
  const engineGainRef = useRef(null);

  // Key tracking state
  const keysRef = useRef({
    right: false,
    left: false,
    boost: false,
    jump: false,
    restart: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    let animationFrameId;

    // Responsive Canvas Sizing
    const handleResize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    // Matter.js Setup
    const { Engine, World, Bodies, Body, Constraint, Vector } = Matter;

    const engine = Engine.create({
      gravity: { x: 0, y: 1.25 },
    });
    const world = engine.world;

    // Game Variables
    let camera = { x: 0, y: 0, zoom: 1.0 };
    let particles = [];
    let clouds = [];
    let finishLineX = 20000;
    let groundBodies = [];
    let dynamicObstacles = [];
    let isCrashed = false;
    let isWon = false;
    let flipTimer = 0;
    let jumpCooldown = 0;
    let nitroAmount = 100;
    let driverHeadLean = 0;

    // Procedural Organic Sky Clouds (Layered Volumetric Cumulus)
    const generateCloudPuffs = (scale) => {
      const puffs = [];
      // Main central dome
      puffs.push({ dx: 0, dy: -10 * scale, r: (36 + Math.random() * 14) * scale });
      // Left side puffs
      puffs.push({ dx: -30 * scale, dy: 0, r: (24 + Math.random() * 10) * scale });
      puffs.push({ dx: -55 * scale, dy: 8 * scale, r: (18 + Math.random() * 8) * scale });
      // Right side puffs
      puffs.push({ dx: 32 * scale, dy: -2 * scale, r: (28 + Math.random() * 10) * scale });
      puffs.push({ dx: 60 * scale, dy: 10 * scale, r: (20 + Math.random() * 8) * scale });
      // Top peak puff
      if (Math.random() > 0.35) {
        puffs.push({ dx: 12 * scale, dy: -22 * scale, r: (22 + Math.random() * 10) * scale });
      }
      // Lower fill puffs for flat-ish cumulus base
      puffs.push({ dx: -15 * scale, dy: 12 * scale, r: (22 + Math.random() * 8) * scale });
      puffs.push({ dx: 18 * scale, dy: 14 * scale, r: (22 + Math.random() * 8) * scale });
      return puffs;
    };

    for (let i = 0; i < 22; i++) {
      const layer = i % 3; // 0: Far, 1: Mid, 2: Near
      const scale = layer === 0 ? 0.65 + Math.random() * 0.25 : layer === 1 ? 0.95 + Math.random() * 0.3 : 1.25 + Math.random() * 0.35;
      const skyMaxY = Math.min(canvas.height * 0.28, 200);
      const skyY = 35 + Math.random() * (skyMaxY - 35);

      clouds.push({
        x: Math.random() * 16000 - 1000,
        y: skyY,
        scale: scale,
        speed: (Math.random() * 0.16 + 0.06) * (layer === 0 ? 0.5 : layer === 1 ? 0.8 : 1.2),
        layer: layer,
        opacity: layer === 0 ? 0.52 + Math.random() * 0.15 : layer === 1 ? 0.76 + Math.random() * 0.14 : 0.88 + Math.random() * 0.1,
        puffs: generateCloudPuffs(scale),
      });
    }

    // Audio Engine Synthesizer
    const initAudio = () => {
      if (audioCtxRef.current) return;
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        audioCtxRef.current = new AudioContext();
        const audioCtx = audioCtxRef.current;

        const osc1 = audioCtx.createOscillator();
        const osc2 = audioCtx.createOscillator();
        const subOsc = audioCtx.createOscillator();

        osc1.type = 'sawtooth';
        osc2.type = 'square';
        subOsc.type = 'triangle';

        osc1.frequency.setValueAtTime(45, audioCtx.currentTime);
        osc2.frequency.setValueAtTime(45.8, audioCtx.currentTime);
        subOsc.frequency.setValueAtTime(22.5, audioCtx.currentTime);

        const engineFilter = audioCtx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.setValueAtTime(280, audioCtx.currentTime);
        engineFilter.Q.setValueAtTime(2.2, audioCtx.currentTime);

        const engineGain = audioCtx.createGain();
        engineGain.gain.setValueAtTime(0, audioCtx.currentTime);

        osc1.connect(engineFilter);
        osc2.connect(engineFilter);
        subOsc.connect(engineFilter);
        engineFilter.connect(engineGain);
        engineGain.connect(audioCtx.destination);

        osc1.start();
        osc2.start();
        subOsc.start();

        engineNodesRef.current = { osc1, osc2, subOsc, filter: engineFilter };
        engineGainRef.current = engineGain;
      } catch (e) {}
    };

    const playJumpSound = () => {
      if (isMuted || !audioCtxRef.current) return;
      try {
        const audioCtx = audioCtxRef.current;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(600, audioCtx.currentTime + 0.2);

        gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);

        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.2);
      } catch (e) {}
    };

    const playCrashSound = () => {
      if (isMuted || !audioCtxRef.current) return;
      try {
        const audioCtx = audioCtxRef.current;
        const bufferSize = audioCtx.sampleRate * 0.4;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, audioCtx.currentTime);
        filter.frequency.exponentialRampToValueAtTime(60, audioCtx.currentTime + 0.4);

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.85, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.4);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(audioCtx.destination);

        noise.start();
      } catch (e) {}
    };

    const playWinSound = () => {
      if (isMuted || !audioCtxRef.current) return;
      try {
        const audioCtx = audioCtxRef.current;
        const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
        notes.forEach((freq, index) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, audioCtx.currentTime + index * 0.08);

          gain.gain.setValueAtTime(0.35, audioCtx.currentTime + index * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + index * 0.08 + 0.3);

          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(audioCtx.currentTime + index * 0.08);
          osc.stop(audioCtx.currentTime + index * 0.08 + 0.3);
        });
      } catch (e) {}
    };

    // Construct Electric Blue Hill Climber Vehicle & Springs
    const createVehicle = (x, y) => {
      const spec = VEHICLE_SPEC;
      const chassisWidth = spec.chassisWidth;
      const chassisHeight = spec.chassisHeight;
      const wheelRadius = spec.wheelRadius;

      const chassis = Bodies.rectangle(x, y - 12, chassisWidth, chassisHeight, {
        density: spec.density,
        friction: 0.8,
        restitution: 0.05,
        label: 'chassis',
        collisionFilter: { group: -1 },
      });

      const rearWheel = Bodies.circle(x - chassisWidth * 0.36, y + 26, wheelRadius, {
        density: 0.005,
        friction: spec.wheelFriction,
        frictionStatic: spec.wheelFriction * 3.0,
        restitution: 0.35,
        label: 'wheel',
        collisionFilter: { group: -1 },
      });

      const frontWheel = Bodies.circle(x + chassisWidth * 0.36, y + 26, wheelRadius, {
        density: 0.005,
        friction: spec.wheelFriction,
        frictionStatic: spec.wheelFriction * 3.0,
        restitution: 0.35,
        label: 'wheel',
        collisionFilter: { group: -1 },
      });

      const springStiffness = spec.springStiffness;
      const springDamping = spec.springDamping;
      const springLength = spec.springLength;

      const rearSpring = Constraint.create({
        bodyA: chassis,
        pointA: { x: -chassisWidth * 0.36, y: 12 },
        bodyB: rearWheel,
        pointB: { x: 0, y: 0 },
        stiffness: springStiffness,
        damping: springDamping,
        length: springLength,
      });

      const frontSpring = Constraint.create({
        bodyA: chassis,
        pointA: { x: chassisWidth * 0.36, y: 12 },
        bodyB: frontWheel,
        pointB: { x: 0, y: 0 },
        stiffness: springStiffness,
        damping: springDamping,
        length: springLength,
      });

      const rearAxleGuide = Constraint.create({
        bodyA: chassis,
        pointA: { x: -chassisWidth * 0.36, y: -4 },
        bodyB: rearWheel,
        pointB: { x: 0, y: 0 },
        stiffness: 0.85,
        length: springLength + 6,
      });

      const frontAxleGuide = Constraint.create({
        bodyA: chassis,
        pointA: { x: chassisWidth * 0.36, y: -4 },
        bodyB: frontWheel,
        pointB: { x: 0, y: 0 },
        stiffness: 0.85,
        length: springLength + 6,
      });

      World.add(world, [
        chassis,
        rearWheel,
        frontWheel,
        rearSpring,
        frontSpring,
        rearAxleGuide,
        frontAxleGuide,
      ]);

      return { chassis, rearWheel, frontWheel, spec };
    };

    // EPIC LONG TRAVEL TERRAIN GENERATOR
    const createLevel = (levelNum) => {
      groundBodies = [];
      dynamicObstacles = [];

      const addRoadSegment = (startX, startY, endX, endY, thickness = 60, label = 'road') => {
        const dx = endX - startX;
        const dy = endY - startY;
        const len = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const midX = (startX + endX) / 2;
        const midY = (startY + endY) / 2;

        const block = Bodies.rectangle(midX, midY, len + 4, thickness, {
          isStatic: true,
          angle: angle,
          friction: 0.95,
          frictionStatic: 5.0,
          label: label,
        });
        groundBodies.push(block);
        return block;
      };

      const addSuspensionBridge = (startX, y, plankCount = 14) => {
        const plankW = 48;
        let prevPlank = null;

        for (let i = 0; i < plankCount; i++) {
          const isEnd = i === 0 || i === plankCount - 1;
          const plank = Bodies.rectangle(startX + i * plankW, y, plankW, 20, {
            isStatic: isEnd,
            density: 0.002,
            friction: 0.9,
            restitution: 0.25,
            label: 'wooden_bridge',
          });
          groundBodies.push(plank);

          if (prevPlank) {
            const joint = Constraint.create({
              bodyA: prevPlank,
              pointA: { x: plankW / 2 - 2, y: 0 },
              bodyB: plank,
              pointB: { x: -plankW / 2 + 2, y: 0 },
              stiffness: 0.75,
              length: 0,
            });
            World.add(world, joint);
          }
          prevPlank = plank;
        }
      };

      finishLineX = 18000 + (levelNum - 1) * 4500;

      const stepWidth = 140;
      const totalSteps = Math.ceil(finishLineX / stepWidth) + 10;

      let currentX = -300;
      let currentY = 520;

      addRoadSegment(currentX, currentY, 800, currentY);
      currentX = 800;

      for (let i = 0; i < totalSteps; i++) {
        const nextX = currentX + stepWidth;
        const freq1 = 0.0004 + levelNum * 0.0001;
        const freq2 = 0.0012 + levelNum * 0.0002;
        const amp1 = 120 + levelNum * 40;
        const amp2 = 60 + levelNum * 20;

        let nextY = 520 - Math.sin(nextX * freq1) * amp1 - Math.cos(nextX * freq2) * amp2;

        if (i > 10 && i % 25 === 0) {
          addSuspensionBridge(currentX, currentY, 14);
          currentX += 14 * 48;
          currentY += (Math.random() - 0.5) * 40;
          continue;
        }

        if (i > 8 && i % 18 === 0) {
          const rampPeakX = currentX + 300;
          const rampPeakY = currentY - 140;
          addRoadSegment(currentX, currentY, rampPeakX, rampPeakY);
          currentX = rampPeakX + 220;
          currentY = rampPeakY + 180;
          addRoadSegment(rampPeakX + 220, currentY, currentX + 140, currentY);
          currentX += 140;
          continue;
        }

        addRoadSegment(currentX, currentY, nextX, nextY);

        if (i % 15 === 0 && i > 5) {
          for (let c = 0; c < Math.floor(Math.random() * 3) + 2; c++) {
            const crate = Bodies.rectangle(currentX + c * 38, currentY - 40, 36, 36, {
              density: 0.001,
              friction: 0.7,
              restitution: 0.4,
              label: 'crate',
            });
            dynamicObstacles.push(crate);
          }
        }

        currentX = nextX;
        currentY = nextY;
      }

      addRoadSegment(currentX, currentY, finishLineX + 800, currentY);

      World.add(world, [...groundBodies, ...dynamicObstacles]);
    };

    createLevel(currentLevel);
    let { chassis, rearWheel, frontWheel, spec } = createVehicle(150, 440);

    // Key Listeners
    const handleKeyDown = (e) => {
      initAudio();
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keysRef.current.right = true;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keysRef.current.left = true;
      if (e.code === 'Space') keysRef.current.boost = true;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') keysRef.current.jump = true;
      if (e.code === 'KeyR') {
        restartGame();
      }
    };

    const handleKeyUp = (e) => {
      if (e.code === 'KeyD' || e.code === 'ArrowRight') keysRef.current.right = false;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') keysRef.current.left = false;
      if (e.code === 'Space') keysRef.current.boost = false;
      if (e.code === 'KeyW' || e.code === 'ArrowUp') keysRef.current.jump = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    const restartGame = () => {
      World.clear(world, false);
      Engine.clear(engine);
      createLevel(currentLevel);
      const vehicleObj = createVehicle(150, 440);
      chassis = vehicleObj.chassis;
      rearWheel = vehicleObj.rearWheel;
      frontWheel = vehicleObj.frontWheel;
      spec = vehicleObj.spec;

      isCrashed = false;
      isWon = false;
      flipTimer = 0;
      nitroAmount = 100;
      particles = [];
      setGameState('playing');
    };

    canvasRef.current.restartTrigger = restartGame;

    // --- MAIN GAME LOOP ---
    const render = () => {
      Engine.update(engine, 1000 / 60);

      const currentSpeed = Math.round(
        Math.hypot(chassis.velocity.x, chassis.velocity.y) * 2.2
      );
      const distanceMoved = Math.max(0, Math.floor((chassis.position.x - 150) / 10));

      if (speedTextRef.current) speedTextRef.current.innerText = currentSpeed;
      if (distTextRef.current) distTextRef.current.innerText = distanceMoved;
      if (nitroFillRef.current) nitroFillRef.current.style.width = `${nitroAmount}%`;

      if (jumpCooldown > 0) jumpCooldown--;

      // Driver head G-force physics lean
      const targetLean =
        (keysRef.current.right ? 0.35 : keysRef.current.left ? -0.35 : 0) -
        chassis.angularVelocity * 2.5;
      driverHeadLean += (targetLean - driverHeadLean) * 0.15;

      // Controls Logic
      if (!isCrashed && !isWon) {
        const baseTorque = spec.torqueMult * 0.18;
        const maxWheelVel = spec.maxVelMult * 0.38;

        if (keysRef.current.right) {
          Body.setAngularVelocity(
            rearWheel,
            Math.min(rearWheel.angularVelocity + baseTorque, maxWheelVel)
          );
          Body.setAngularVelocity(
            frontWheel,
            Math.min(frontWheel.angularVelocity + baseTorque, maxWheelVel)
          );
          chassis.torque += 0.08;

          // Exhaust Smoke Particles
          if (Math.random() < 0.6) {
            const exhaustX = chassis.position.x - Math.cos(chassis.angle) * (spec.chassisWidth * 0.5);
            const exhaustY = chassis.position.y - Math.sin(chassis.angle) * (spec.chassisWidth * 0.5) + 5;
            particles.push({
              x: exhaustX,
              y: exhaustY,
              vx: -Math.cos(chassis.angle) * (Math.random() * 4 + 2) + (Math.random() - 0.5),
              vy: -Math.sin(chassis.angle) * (Math.random() * 3) - Math.random() * 2,
              radius: Math.random() * 6 + 4,
              alpha: 0.7,
              color: Math.random() > 0.8 ? '#f97316' : '#64748b',
            });
          }
        }

        if (keysRef.current.left) {
          Body.setAngularVelocity(
            rearWheel,
            Math.max(rearWheel.angularVelocity - baseTorque * 0.8, -maxWheelVel * 0.6)
          );
          Body.setAngularVelocity(
            frontWheel,
            Math.max(frontWheel.angularVelocity - baseTorque * 0.8, -maxWheelVel * 0.6)
          );
          chassis.torque -= 0.09;
        }

        // Jump Thruster
        if (keysRef.current.jump && jumpCooldown <= 0) {
          jumpCooldown = 18;

          Body.setVelocity(chassis, {
            x: chassis.velocity.x * 1.08 + 2.2,
            y: Math.min(chassis.velocity.y, -18.0),
          });
          Body.setVelocity(rearWheel, {
            x: rearWheel.velocity.x * 1.08 + 2.2,
            y: Math.min(rearWheel.velocity.y, -18.0),
          });
          Body.setVelocity(frontWheel, {
            x: frontWheel.velocity.x * 1.08 + 2.2,
            y: Math.min(frontWheel.velocity.y, -18.0),
          });

          playJumpSound();

          for (let i = 0; i < 20; i++) {
            particles.push({
              x: chassis.position.x + (Math.random() - 0.5) * 80,
              y: chassis.position.y + 35,
              vx: (Math.random() - 0.5) * 12,
              vy: -Math.random() * 6 - 2,
              radius: Math.random() * 9 + 4,
              alpha: 0.9,
              color: '#38bdf8',
            });
          }
        }

        // Nitro Boost
        if (keysRef.current.boost && nitroAmount > 0) {
          nitroAmount = Math.max(0, nitroAmount - 0.7);

          const forceMag = 0.024;
          const boostForce = {
            x: Math.cos(chassis.angle) * forceMag,
            y: Math.sin(chassis.angle) * forceMag,
          };
          Body.applyForce(chassis, chassis.position, boostForce);

          for (let i = 0; i < 5; i++) {
            particles.push({
              x: chassis.position.x - Math.cos(chassis.angle) * (spec.chassisWidth * 0.5),
              y: chassis.position.y - Math.sin(chassis.angle) * (spec.chassisWidth * 0.5),
              vx: -Math.cos(chassis.angle) * (Math.random() * 8 + 6),
              vy: -Math.sin(chassis.angle) * (Math.random() * 8 + 6) + (Math.random() - 0.5) * 4,
              radius: Math.random() * 11 + 5,
              alpha: 0.95,
              color: Math.random() > 0.3 ? '#ec4899' : '#fbbf24',
            });
          }
        } else if (nitroAmount < 100) {
          nitroAmount = Math.min(100, nitroAmount + 0.12);
        }

        // Audio Engine Modulation
        if (engineNodesRef.current && engineGainRef.current && !isMuted && audioCtxRef.current) {
          const audioCtx = audioCtxRef.current;
          const { osc1, osc2, subOsc, filter } = engineNodesRef.current;

          const gearRatio = currentSpeed < 20 ? 1 : currentSpeed < 45 ? 0.7 : currentSpeed < 70 ? 0.5 : 0.35;
          const targetRPM = 45 + (currentSpeed * gearRatio) * 3.5 + (keysRef.current.right ? 32 : 0);
          const filterCutoff = 260 + (currentSpeed * 8.5) + (keysRef.current.right ? 500 : 0);
          const engineVol = keysRef.current.right ? 0.40 : currentSpeed > 2 ? 0.25 : 0.14;

          osc1.frequency.setTargetAtTime(targetRPM, audioCtx.currentTime, 0.06);
          osc2.frequency.setTargetAtTime(targetRPM * 1.015, audioCtx.currentTime, 0.06);
          subOsc.frequency.setTargetAtTime(targetRPM * 0.5, audioCtx.currentTime, 0.06);

          filter.frequency.setTargetAtTime(filterCutoff, audioCtx.currentTime, 0.08);
          engineGainRef.current.gain.setTargetAtTime(engineVol, audioCtx.currentTime, 0.06);
        }
      } else if (engineGainRef.current && audioCtxRef.current) {
        engineGainRef.current.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.06);
      }

      // Flip Check
      const rawAngle = Math.abs(chassis.angle % (Math.PI * 2));
      const isUpsideDown = rawAngle > 2.0 && rawAngle < 4.2;

      if (isUpsideDown || chassis.position.y > 1400) {
        flipTimer += 1;
        if (flipTimer > 22 && !isCrashed) {
          isCrashed = true;
          setGameState('crashed');
          playCrashSound();

          for (let i = 0; i < 40; i++) {
            particles.push({
              x: chassis.position.x,
              y: chassis.position.y,
              vx: (Math.random() - 0.5) * 16,
              vy: (Math.random() - 0.5) * 16,
              radius: Math.random() * 12 + 4,
              alpha: 1,
              color: ['#ef4444', '#f59e0b', '#38bdf8', '#334155'][Math.floor(Math.random() * 4)],
            });
          }
        }
      } else {
        flipTimer = 0;
      }

      if (chassis.position.x >= finishLineX && !isWon && !isCrashed) {
        isWon = true;
        setGameState('won');
        playWinSound();
      }

      // Camera Follow
      const isMobile = canvas.width < 768;
      const lookahead = chassis.velocity.x * (isMobile ? 16 : 22);
      const targetCamX = chassis.position.x + lookahead - canvas.width * (isMobile ? 0.30 : 0.35);
      const targetCamY = chassis.position.y - canvas.height * (isMobile ? 0.48 : 0.52);

      camera.x += (targetCamX - camera.x) * 0.06;
      camera.y += (targetCamY - camera.y) * 0.06;

      const baseZoom = isMobile ? 0.72 : 0.95;
      const targetZoom = baseZoom - Math.min(currentSpeed * 0.0012, 0.15);
      camera.zoom += (targetZoom - camera.zoom) * 0.05;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // PARALLAX BACKGROUND
      const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
      skyGrad.addColorStop(0, '#0284c7');
      skyGrad.addColorStop(0.45, '#38bdf8');
      skyGrad.addColorStop(0.8, '#7dd3fc');
      skyGrad.addColorStop(1, '#bae6fd');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Sun & Sun Rays Glow
      const sunX = canvas.width - 150;
      const sunY = 120;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 15, sunX, sunY, 110);
      sunGlow.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
      sunGlow.addColorStop(0.35, 'rgba(253, 224, 71, 0.45)');
      sunGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 110, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
      ctx.fill();

      // ULTRA-ELEGANT VOLUMETRIC CUMULUS SKY CLOUDS
      clouds.forEach((cloud) => {
        cloud.x += cloud.speed;
        const parallaxFactor = cloud.layer === 0 ? 0.04 : cloud.layer === 1 ? 0.09 : 0.15;
        const cloudWidth = 500 * cloud.scale;
        const wrapWidth = canvas.width + cloudWidth * 2;
        const rawX = cloud.x - camera.x * parallaxFactor;
        let renderX = ((rawX % wrapWidth) + wrapWidth) % wrapWidth - cloudWidth;
        const renderY = cloud.y;

        ctx.save();
        ctx.globalAlpha = cloud.opacity;

        // 1. Soft Underside Sky Shadow (Shifted slightly down)
        ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.beginPath();
        cloud.puffs.forEach((p) => {
          ctx.arc(renderX + p.dx, renderY + p.dy + 6 * cloud.scale, p.r, 0, Math.PI * 2);
        });
        ctx.fill();

        // 2. Main Cloud Body with Smooth Top-to-Bottom Sky Gradient
        const cloudGrad = ctx.createLinearGradient(
          renderX,
          renderY - 40 * cloud.scale,
          renderX,
          renderY + 30 * cloud.scale
        );
        cloudGrad.addColorStop(0, '#ffffff');
        cloudGrad.addColorStop(0.65, '#f8fafc');
        cloudGrad.addColorStop(1, '#e2e8f0');

        ctx.fillStyle = cloudGrad;
        ctx.beginPath();
        cloud.puffs.forEach((p) => {
          ctx.arc(renderX + p.dx, renderY + p.dy, p.r, 0, Math.PI * 2);
        });
        ctx.fill();

        // 3. Volumetric Fluffy Puff Highlights (Sunlight on top-left of each puff)
        cloud.puffs.forEach((p) => {
          if (p.r < 15 * cloud.scale) return;
          const hx = renderX + p.dx - p.r * 0.25;
          const hy = renderY + p.dy - p.r * 0.3;
          const puffGlow = ctx.createRadialGradient(hx, hy, p.r * 0.05, hx, hy, p.r * 0.85);
          puffGlow.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
          puffGlow.addColorStop(0.5, 'rgba(255, 255, 255, 0.3)');
          puffGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');

          ctx.fillStyle = puffGlow;
          ctx.beginPath();
          ctx.arc(renderX + p.dx, renderY + p.dy, p.r, 0, Math.PI * 2);
          ctx.fill();
        });

        // 4. Subtle Top Edge Bright Rim Highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        cloud.puffs.forEach((p) => {
          if (p.dy <= 0) { // Only top puffs get the rim highlight
            ctx.arc(renderX + p.dx - 2 * cloud.scale, renderY + p.dy - 3 * cloud.scale, p.r * 0.7, 0, Math.PI * 2);
          }
        });
        ctx.fill();

        ctx.restore();
      });

      // Mountains
      ctx.save();
      const mntOffset = -camera.x * 0.15;
      for (let i = -800; i < finishLineX + 2000; i += 380) {
        const mx = i + mntOffset;
        const my = canvas.height - 240 - Math.sin(i * 0.003) * 110;

        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.moveTo(mx, canvas.height);
        ctx.lineTo(mx + 190, my - 160);
        ctx.lineTo(mx + 380, canvas.height);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.moveTo(mx + 190, my - 160);
        ctx.lineTo(mx + 380, canvas.height);
        ctx.lineTo(mx + 190, canvas.height);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(mx + 190, my - 160);
        ctx.lineTo(mx + 230, my - 100);
        ctx.lineTo(mx + 210, my - 110);
        ctx.lineTo(mx + 190, my - 95);
        ctx.lineTo(mx + 170, my - 110);
        ctx.lineTo(mx + 150, my - 100);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Forest Hills
      ctx.save();
      const hillOffset = -camera.x * 0.35;
      ctx.fillStyle = '#064e3b';
      ctx.beginPath();
      ctx.moveTo(-500, canvas.height);
      for (let i = -500; i < finishLineX + 2000; i += 180) {
        const hx = i + hillOffset;
        const hy = canvas.height - 140 + Math.sin(i * 0.007) * 45;
        ctx.lineTo(hx, hy);
      }
      ctx.lineTo(canvas.width + 1500, canvas.height);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#047857';
      for (let i = -400; i < finishLineX + 1500; i += 120) {
        const tx = i + hillOffset;
        const ty = canvas.height - 135 + Math.sin(i * 0.007) * 45;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - 12, ty + 30);
        ctx.lineTo(tx + 12, ty + 30);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // WORLD TRANSFORM
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-canvas.width / 2 - camera.x, -canvas.height / 2 - camera.y);

      // GROUND & ROAD SEGMENTS
      const camMinX = camera.x - canvas.width;
      const camMaxX = camera.x + canvas.width * 2;

      groundBodies.forEach((body) => {
        if (body.position.x < camMinX || body.position.x > camMaxX) return;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(body.vertices[0].x, body.vertices[0].y);
        for (let j = 1; j < body.vertices.length; j++) {
          ctx.lineTo(body.vertices[j].x, body.vertices[j].y);
        }
        ctx.closePath();

        if (body.label === 'wooden_bridge') {
          ctx.fillStyle = '#78350f';
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 3;
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#65a30d';
          ctx.fill();

          ctx.save();
          ctx.fillStyle = '#334155';
          ctx.beginPath();
          ctx.moveTo(body.vertices[0].x, body.vertices[0].y);
          ctx.lineTo(body.vertices[1].x, body.vertices[1].y);
          ctx.lineTo(body.vertices[1].x, body.vertices[1].y + 16);
          ctx.lineTo(body.vertices[0].x, body.vertices[0].y + 16);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(body.vertices[0].x, body.vertices[0].y);
          ctx.lineTo(body.vertices[1].x, body.vertices[1].y);
          ctx.stroke();

          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 3;
          ctx.setLineDash([16, 14]);
          ctx.beginPath();
          ctx.moveTo(body.vertices[0].x, body.vertices[0].y + 8);
          ctx.lineTo(body.vertices[1].x, body.vertices[1].y + 8);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      });

      // Crates
      dynamicObstacles.forEach((crate) => {
        if (crate.position.x < camMinX || crate.position.x > camMaxX) return;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(crate.vertices[0].x, crate.vertices[0].y);
        for (let j = 1; j < crate.vertices.length; j++) {
          ctx.lineTo(crate.vertices[j].x, crate.vertices[j].y);
        }
        ctx.closePath();
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 3;
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(crate.vertices[0].x, crate.vertices[0].y);
        ctx.lineTo(crate.vertices[2].x, crate.vertices[2].y);
        ctx.moveTo(crate.vertices[1].x, crate.vertices[1].y);
        ctx.lineTo(crate.vertices[3].x, crate.vertices[3].y);
        ctx.stroke();
        ctx.restore();
      });

      // Finish Line Banner
      ctx.save();
      ctx.translate(finishLineX, 300);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 10, 180);

      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 7; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#000000';
          ctx.fillRect(10 + c * 11, r * 11, 11, 11);
        }
      }
      ctx.restore();

      // Render Particles (Smoke, Sparks, Flame)
      particles.forEach((p, idx) => {
        p.x += p.vx;
        p.y += p.vy;
        p.radius *= 0.95;
        p.alpha -= 0.022;

        if (p.alpha <= 0 || p.radius <= 0.5) {
          particles.splice(idx, 1);
        } else {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      });

      // --- REALISTIC DYNAMIC COIL-OVER SUSPENSION & CHROME PISTON RODS ---
      const drawCoilOverShock = (mountPos, wheelPos, springColor) => {
        ctx.save();
        const dx = wheelPos.x - mountPos.x;
        const dy = wheelPos.y - mountPos.y;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);

        ctx.translate(mountPos.x, mountPos.y);
        ctx.rotate(angle);

        // 1. Black Top Hydraulic Damper Housing
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillRect(-4, 0, 8, dist * 0.45);

        // 2. Shiny Metallic Chrome Piston Shaft
        const chromeGrad = ctx.createLinearGradient(-3, 0, 3, 0);
        chromeGrad.addColorStop(0, '#94a3b8');
        chromeGrad.addColorStop(0.5, '#ffffff');
        chromeGrad.addColorStop(1, '#64748b');
        ctx.fillStyle = chromeGrad;
        ctx.fillRect(-3, dist * 0.35, 6, dist * 0.65);

        // 3. Realistic Dynamic Coil Spring
        ctx.strokeStyle = springColor;
        ctx.lineWidth = 4;
        ctx.beginPath();
        const coils = 7;
        const coilWidth = 10;
        for (let i = 0; i <= coils; i++) {
          const py = (dist * i) / coils;
          const px = (i % 2 === 0 ? 1 : -1) * coilWidth;
          if (i === 0) ctx.moveTo(0, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // 4. Bottom Mount Eyelet
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(0, dist, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      const rearMountPos = Vector.add(
        chassis.position,
        Vector.rotate({ x: -spec.chassisWidth * 0.36, y: 12 }, chassis.angle)
      );
      const frontMountPos = Vector.add(
        chassis.position,
        Vector.rotate({ x: spec.chassisWidth * 0.36, y: 12 }, chassis.angle)
      );

      drawCoilOverShock(rearMountPos, rearWheel.position, spec.accentColor);
      drawCoilOverShock(frontMountPos, frontWheel.position, spec.accentColor);

      // --- HIGH-DETAIL REALISTIC WHEEL RENDERER (With Deflection & Brake Caliper) ---
      const drawWheel = (wheel) => {
        ctx.save();
        ctx.translate(wheel.position.x, wheel.position.y);
        ctx.rotate(wheel.angle);

        const r = spec.wheelRadius;

        // 1. Outer Massive Deep Black Rubber Tire
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // 2. 12 Aggressive Deep-Cut Mud-Terrain Tread Lugs
        ctx.fillStyle = '#0f172a';
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
          ctx.save();
          ctx.rotate(a);
          ctx.fillRect(r * 0.8, -r * 0.16, r * 0.25, r * 0.32);
          ctx.restore();
        }

        // 3. Sidewall Rubber Ring Detail
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
        ctx.stroke();

        // 4. Slotted Metallic Brake Rotor Disc
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
        ctx.fill();

        // Crimson Red Brake Caliper
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(-r * 0.1, -r * 0.15, r * 0.22, Math.PI * 0.5, Math.PI * 1.5);
        ctx.fill();

        // 5. Metallic Silver Alloy Rim
        const rimGrad = ctx.createRadialGradient(0, 0, 3, 0, 0, r * 0.55);
        rimGrad.addColorStop(0, '#ffffff');
        rimGrad.addColorStop(0.5, '#cbd5e1');
        rimGrad.addColorStop(1, '#64748b');
        ctx.fillStyle = rimGrad;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
        ctx.fill();

        // 6. Outer Beadlock Rim Ring with Accent Yellow Color
        ctx.strokeStyle = spec.accentColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
        ctx.stroke();

        // 7. Outer Beadlock Screws (10 Screws)
        ctx.fillStyle = '#1e293b';
        for (let b = 0; b < Math.PI * 2; b += Math.PI / 5) {
          const bx = Math.cos(b) * r * 0.48;
          const by = Math.sin(b) * r * 0.48;
          ctx.beginPath();
          ctx.arc(bx, by, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }

        // 8. 5 Heavy-Duty Alloy Wheel Spokes
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = r * 0.12;
        for (let a = 0; a < Math.PI * 2; a += (Math.PI * 2) / 5) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42);
          ctx.stroke();
        }

        // 9. Center Blue Hub Cap & Gold Nut
        ctx.fillStyle = spec.color;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.08, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      drawWheel(rearWheel);
      drawWheel(frontWheel);

      // --- ULTRA-REALISTIC ELECTRIC BLUE HILL CLIMB RACE CAR ---
      ctx.save();
      ctx.translate(chassis.position.x, chassis.position.y);
      ctx.rotate(chassis.angle);

      const w = spec.chassisWidth;
      const h = spec.chassisHeight;

      // Wheel Arch Fenders
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-w * 0.46, h * 0.2, 38, 10);
      ctx.fillRect(w * 0.22, h * 0.2, 38, 10);

      // Winch Bumper & Steel Bullbar
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w * 0.46, -10, 16, 22);

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.48, -10);
      ctx.lineTo(w * 0.54, -24);
      ctx.lineTo(w * 0.58, -24);
      ctx.lineTo(w * 0.52, -10);
      ctx.stroke();

      // Black Tubular Steel Roll Cage
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-w * 0.48, -h * 0.5);
      ctx.lineTo(-w * 0.1, -h * 1.35);
      ctx.lineTo(w * 0.25, -h * 1.35);
      ctx.lineTo(w * 0.38, -h * 0.5);
      ctx.stroke();

      // Exposed Engine Block & Chrome Air Intake Scoop
      ctx.fillStyle = '#475569';
      ctx.fillRect(w * 0.18, -h * 0.85, 24, 14);

      const chromeIntakeGrad = ctx.createLinearGradient(w * 0.2, -h * 1.2, w * 0.32, -h * 0.85);
      chromeIntakeGrad.addColorStop(0, '#ffffff');
      chromeIntakeGrad.addColorStop(1, '#475569');
      ctx.fillStyle = chromeIntakeGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.18, -h * 0.85);
      ctx.lineTo(w * 0.14, -h * 1.2);
      ctx.lineTo(w * 0.32, -h * 1.2);
      ctx.lineTo(w * 0.3, -h * 0.85);
      ctx.closePath();
      ctx.fill();

      // Driver with Blue Helmet
      ctx.save();
      ctx.translate(w * 0.05, -h * 0.8);
      ctx.rotate(driverHeadLean);

      // Driver Body
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-10, 4, 18, 16);

      // Steering Wheel
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(10, 6, 7, 0, Math.PI * 2);
      ctx.stroke();

      // Racing Helmet
      ctx.fillStyle = spec.helmetColor;
      ctx.beginPath();
      ctx.arc(0, -4, 9, 0, Math.PI * 2);
      ctx.fill();

      // Dark Visor
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(2, -7, 6, 5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(4, -6, 3, 2);
      ctx.restore();

      // Metallic Electric Blue Chassis Body Panels
      const bodyGrad = ctx.createLinearGradient(0, -h * 0.5, 0, h * 0.5);
      bodyGrad.addColorStop(0, spec.gradientTop);
      bodyGrad.addColorStop(0.5, spec.gradientMid);
      bodyGrad.addColorStop(1, spec.gradientBot);
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-w * 0.48, -h * 0.5, w * 0.94, h, 6);
      ctx.fill();
      ctx.stroke();

      // Side Racing Decal Line
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-w * 0.44, 0);
      ctx.lineTo(w * 0.42, 0);
      ctx.stroke();

      // Headlight & Light Cone
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(w * 0.46, -4, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      World.clear(world, false);
      Engine.clear(engine);
    };
  }, [currentLevel, isMuted]);

  const handleRestartClick = () => {
    if (canvasRef.current && canvasRef.current.restartTrigger) {
      canvasRef.current.restartTrigger();
    }
  };

  const handleNextLevel = () => {
    setCurrentLevel((prev) => (prev < totalLevels ? prev + 1 : 1));
    setGameState('playing');
  };

  return (
    <div
      className="game-container"
      ref={containerRef}
      tabIndex={0}
      onClick={() => containerRef.current?.focus()}
    >
      <canvas ref={canvasRef} />

      {/* UI Overlay HUD */}
      <div className="hud-overlay">
        <div className="hud-top">
          {/* Stage Selector */}
          <div className="hud-card stage-selector">
            <button
              className="stage-nav-btn"
              onClick={() => setCurrentLevel((prev) => (prev > 1 ? prev - 1 : totalLevels))}
              title="Previous Stage"
            >
              ◀
            </button>
            <span className="level-badge">STAGE {currentLevel} / {totalLevels}</span>
            <button
              className="stage-nav-btn"
              onClick={() => setCurrentLevel((prev) => (prev < totalLevels ? prev + 1 : 1))}
              title="Next Stage"
            >
              ▶
            </button>
          </div>

          <div className="hud-card hud-stats">
            <div className="stat-item">
              <span className="stat-label">Distance</span>
              <span className="stat-value">
                <span ref={distTextRef}>0</span> <small style={{ fontSize: '0.8rem' }}>M</small>
              </span>
            </div>

            <div className="stat-item">
              <span className="stat-label">Speed</span>
              <span className="stat-value">
                <span ref={speedTextRef}>0</span> <small style={{ fontSize: '0.8rem' }}>KM/H</small>
              </span>
            </div>

            <div className="stat-item">
              <span className="stat-label">Nitro</span>
              <div className="nitro-bar-container">
                <div
                  ref={nitroFillRef}
                  className={`nitro-bar-fill ${keysRef.current.boost ? 'active' : ''}`}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <button
              className="icon-btn"
              onClick={() => setIsMuted(!isMuted)}
              title="Toggle Sound"
            >
              {isMuted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        {/* Bottom HUD Bar */}
        <div className="hud-bottom">
          <div className="control-group">
            <button
              className="control-btn"
              onMouseDown={() => (keysRef.current.left = true)}
              onMouseUp={() => (keysRef.current.left = false)}
              onMouseLeave={() => (keysRef.current.left = false)}
              onTouchStart={(e) => { e.preventDefault(); keysRef.current.left = true; }}
              onTouchEnd={(e) => { e.preventDefault(); keysRef.current.left = false; }}
              title="Reverse / Tilt Back (A / ⬅)"
            >
              ◀
            </button>
            <button
              className="control-btn"
              onMouseDown={() => (keysRef.current.right = true)}
              onMouseUp={() => (keysRef.current.right = false)}
              onMouseLeave={() => (keysRef.current.right = false)}
              onTouchStart={(e) => { e.preventDefault(); keysRef.current.right = true; }}
              onTouchEnd={(e) => { e.preventDefault(); keysRef.current.right = false; }}
              title="Accelerate / Tilt Forward (D / ➔)"
            >
              ▶
            </button>
          </div>

          <div className="hud-controls-hint">
            <span>
              <span className="key-badge">D</span> / <span className="key-badge">➔</span> Drive
            </span>
            <span>
              <span className="key-badge">A</span> / <span className="key-badge">⬅</span> Tilt / Flip
            </span>
            <span>
              <span className="key-badge">W</span> / <span className="key-badge">⬆</span> Jump
            </span>
            <span>
              <span className="key-badge">SPACE</span> Nitro
            </span>
            <span>
              <span className="key-badge">R</span> Restart
            </span>
          </div>

          <div className="control-group">
            <button
              className="control-btn jump-btn"
              onMouseDown={() => (keysRef.current.jump = true)}
              onMouseUp={() => (keysRef.current.jump = false)}
              onMouseLeave={() => (keysRef.current.jump = false)}
              onTouchStart={(e) => { e.preventDefault(); keysRef.current.jump = true; }}
              onTouchEnd={(e) => { e.preventDefault(); keysRef.current.jump = false; }}
              title="Spring Jump (W / ⬆)"
            >
              🦘
            </button>
            <button
              className="control-btn boost-btn"
              onMouseDown={() => (keysRef.current.boost = true)}
              onMouseUp={() => (keysRef.current.boost = false)}
              onMouseLeave={() => (keysRef.current.boost = false)}
              onTouchStart={(e) => { e.preventDefault(); keysRef.current.boost = true; }}
              onTouchEnd={(e) => { e.preventDefault(); keysRef.current.boost = false; }}
              title="Nitro Boost (SPACE)"
            >
              🔥
            </button>
          </div>
        </div>
      </div>

      {/* Crashed Restart Modal */}
      {gameState === 'crashed' && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h2 className="modal-title crash">STAGE {currentLevel} FAILED!</h2>
            <p className="modal-desc">
              Your race car flipped over! Use A / D in mid-air to balance your vehicle!
            </p>
            <button className="action-btn" onClick={handleRestartClick}>
              RETRY STAGE (R)
            </button>
          </div>
        </div>
      )}

      {/* Stage Cleared Modal */}
      {gameState === 'won' && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h2 className="modal-title win">STAGE {currentLevel} CLEARED! 🎉</h2>
            <p className="modal-desc">
              Unbelievable endurance! You conquered the extended {finishLineX / 10}M hill climb course!
            </p>
            <button className="action-btn" onClick={handleNextLevel}>
              {currentLevel < totalLevels ? `NEXT (STAGE ${currentLevel + 1})` : 'REPLAY STAGE 1'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Home;
