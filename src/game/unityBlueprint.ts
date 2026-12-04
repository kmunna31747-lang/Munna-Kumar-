export interface UnityDocSection {
  id: string;
  title: string;
  subtitle: string;
  language: 'csharp' | 'text';
  code: string;
}

export const UNITY_BLUEPRINT_SECTIONS: UnityDocSection[] = [
  {
    id: 'architecture',
    title: '01. Unity Project Folder & Phased Roadmap',
    subtitle: 'Modular URP Android Architecture (Honest Offline + Netcode Blueprint)',
    language: 'text',
    code: `MBFireIndia_UnityProject/
├── Assets/
│   ├── _Core/
│   │   ├── GameBootstrap.cs           # Singleton service locator & scene flow
│   │   ├── ProfilePersistence.cs      # Encrypted local JSON + cloud sync adapter
│   │   └── AudioPoolManager.cs        # Spatial 3D gunshots & surface impacts
│   ├── Characters/
│   │   ├── PlayerController.cs        # CharacterController TPS + Mobile Touch Input
│   │   ├── CharacterAbilitySystem.cs  # Passive/Active cooldown skills (Arjun/Kavya/Vikram/Meera)
│   │   └── EmoteAnimatorBridge.cs     # Avatar upper/full-body emote trigger layer
│   ├── Combat/
│   │   ├── WeaponSystem.cs            # ScriptableObject ballistics, recoil, ADS FOV
│   │   ├── GlooWallDeployer.cs        # Grounded raycast curved shield + destructible HP
│   │   ├── HealthArmorSystem.cs       # 200 HP + 100 EP conversion & Medkit channel
│   │   └── PooledProjectileVFX.cs     # Zero-GC object pooling for tracers & sparks
│   ├── AI/
│   │   ├── AIBotStateMachine.cs       # NavMesh FSM (Loot, ZoneRun, Engage, GlooCover)
│   │   └── BotPerceptionSensor.cs     # Throttled FOV + gunshot audio hearing
│   ├── World/
│   │   ├── SafeZoneManager.cs         # 4-phase shrinking energy dome + DPS ticks
│   │   └── LootSpawner.cs             # Weighted zone loot tables
│   └── UI/
│       ├── TouchJoystick.cs           # Dynamic floating thumbstick + sprint lock
│       └── MinimapRenderer.cs         # Orthographic/2D radar projection

HONEST NETWORKING NOTE:
This playable web build runs 100% locally in-browser with autonomous AI bots across
Battle Royale Solo, Clash Squad 4v4 (3 AI allies vs 4 AI enemies), and Training Grounds.
No fake matchmaking or simulated online servers are claimed. For production Android
multiplayer, integrate Unity Netcode for GameObjects (NGO) or Mirror + Relay/Photon
Fusion with server-authoritative hit validation and lag-compensated raycasts.

PHASED IMPLEMENTATION ROADMAP:
Phase 1: Core TPS Movement, Mobile Dual-Touch Controls, Weapon Raycasting & Object Pools
Phase 2: Gloo Wall Placement System, Shrinking Safe Zone & Destructible Cover
Phase 3: NavMesh AI Combatants, Clash Squad 4v4 Rounds & Loot Economy
Phase 4: Operator Abilities, Outfits, Emotes, Rank Ladder & Mission Persistence
Phase 5: Android URP Optimization (ASTC textures, GPU Instancing, 60fps thermal budget)`,
  },
  {
    id: 'player_controller',
    title: '02. PlayerController.cs (TPS + Mobile Input)',
    subtitle: 'CharacterController movement, sprint, crouch, camera orbit & recoil damping',
    language: 'csharp',
    code: `using UnityEngine;

namespace MBFireIndia.Characters
{
    [RequireComponent(typeof(CharacterController))]
    public sealed class PlayerController : MonoBehaviour
    {
        [Header("Locomotion")]
        [SerializeField] private float walkSpeed = 5.4f;
        [SerializeField] private float sprintSpeed = 8.2f;
        [SerializeField] private float crouchSpeed = 3.1f;
        [SerializeField] private float jumpHeight = 1.45f;
        [SerializeField] private float gravity = -24f;

        [Header("Camera Rig")]
        [SerializeField] private Transform cameraPivot;
        [SerializeField] private float minPitch = -42f;
        [SerializeField] private float maxPitch = 62f;

        private CharacterController _cc;
        private Vector3 _velocity;
        private float _yaw;
        private float _pitch;
        private bool _isCrouching;

        public Vector2 MoveInput { get; set; }   // Driven by TouchJoystick or WASD
        public Vector2 LookDelta { get; set; }   // Driven by Right-Screen Drag or Mouse
        public bool SprintHeld { get; set; }

        private void Awake() => _cc = GetComponent<CharacterController>();

        private void Update()
        {
            float dt = Mathf.Min(Time.deltaTime, 0.05f);
            UpdateLook();
            UpdateMovement(dt);
        }

        private void UpdateLook()
        {
            _yaw += LookDelta.x;
            _pitch = Mathf.Clamp(_pitch - LookDelta.y, minPitch, maxPitch);
            transform.rotation = Quaternion.Euler(0f, _yaw, 0f);
            cameraPivot.localRotation = Quaternion.Euler(_pitch, 0f, 0f);
            LookDelta = Vector2.zero;
        }

        private void UpdateMovement(float dt)
        {
            Vector3 move = (transform.right * MoveInput.x + transform.forward * MoveInput.y);
            if (move.sqrMagnitude > 1f) move.Normalize();

            float speed = _isCrouching ? crouchSpeed : (SprintHeld && MoveInput.y > 0.3f ? sprintSpeed : walkSpeed);
            _cc.Move(move * (speed * dt));

            if (_cc.isGrounded && _velocity.y < 0f) _velocity.y = -2f;
            _velocity.y += gravity * dt;
            _cc.Move(_velocity * dt);
        }

        public void TriggerJump()
        {
            if (_cc.isGrounded)
            {
                _isCrouching = false;
                _velocity.y = Mathf.Sqrt(jumpHeight * -2f * gravity);
            }
        }

        public void ToggleCrouch()
        {
            _isCrouching = !_isCrouching;
            _cc.height = _isCrouching ? 1.15f : 1.8f;
            _cc.center = new Vector3(0f, _cc.height * 0.5f, 0f);
        }
    }
}`,
  },
  {
    id: 'gloo_wall',
    title: '03. GlooWallDeployer.cs',
    subtitle: 'Instant terrain-aligned curved barrier placement with destructible HP',
    language: 'csharp',
    code: `using UnityEngine;

namespace MBFireIndia.Combat
{
    public sealed class GlooWallDeployer : MonoBehaviour
    {
        [SerializeField] private GameObject glooWallPrefab;
        [SerializeField] private float deployDistance = 3.6f;
        [SerializeField] private LayerMask groundMask;
        [SerializeField] private int charges = 3;

        public bool TryDeploy(Transform aimTransform, float durabilityMultiplier = 1f)
        {
            if (charges <= 0 || glooWallPrefab == null) return false;

            Vector3 flatForward = Vector3.ProjectOnPlane(aimTransform.forward, Vector3.up).normalized;
            Vector3 probeOrigin = transform.position + flatForward * deployDistance + Vector3.up * 4f;

            if (!Physics.Raycast(probeOrigin, Vector3.down, out RaycastHit hit, 12f, groundMask))
                return false;

            Quaternion facing = Quaternion.LookRotation(flatForward, Vector3.up);
            GameObject wall = Instantiate(glooWallPrefab, hit.point, facing);

            if (wall.TryGetComponent(out DestructibleBarrier barrier))
            {
                barrier.Initialize(Mathf.RoundToInt(320f * durabilityMultiplier));
            }

            charges--;
            return true;
        }
    }
}`,
  },
  {
    id: 'ai_bot',
    title: '04. AIBotStateMachine.cs & SafeZoneManager.cs',
    subtitle: 'Tactical NavMesh bot FSM with zone awareness & automatic Gloo cover',
    language: 'csharp',
    code: `using UnityEngine;
using UnityEngine.AI;

namespace MBFireIndia.AI
{
    public enum BotState { Patrol, ZoneRun, Engage, DeployGloo, Heal }

    public sealed class AIBotStateMachine : MonoBehaviour
    {
        [SerializeField] private NavMeshAgent agent;
        [SerializeField] private float detectionRange = 52f;
        [SerializeField] private float preferredCombatRange = 22f;

        private BotState _state = BotState.Patrol;
        private Transform _target;
        private float _hp = 200f;
        private float _thinkTimer;

        private void Update()
        {
            _thinkTimer -= Time.deltaTime;
            if (_thinkTimer > 0f) return;
            _thinkTimer = 0.2f; // 5 Hz tactical AI budget for Android CPU savings

            if (!SafeZoneManager.Instance.IsInsideSafeZone(transform.position))
            {
                _state = BotState.ZoneRun;
                agent.SetDestination(SafeZoneManager.Instance.CurrentCenter);
                return;
            }

            if (_hp < 65f && HasGlooWall())
            {
                _state = BotState.DeployGloo;
                DeployDefensiveGloo();
                _state = BotState.Heal;
                return;
            }

            if (_target != null && Vector3.Distance(transform.position, _target.position) <= detectionRange)
            {
                _state = BotState.Engage;
                StrafeAndFire(_target);
            }
        }

        private bool HasGlooWall() => true;
        private void DeployDefensiveGloo() { /* Spawn wall facing threat */ }
        private void StrafeAndFire(Transform enemy) { /* Burst fire with spread */ }
    }
}`,
  },
  {
    id: 'android_opt',
    title: '05. Android URP Optimization Checklist',
    subtitle: 'Sustained 60 FPS on mid-range Snapdragon & Dimensity handsets',
    language: 'text',
    code: `ANDROID PERFORMANCE & THERMAL BUDGET (TARGET: 60 FPS, < 1.2 GB RAM)
1. Rendering Pipeline:
   - Unity URP Forward Renderer, MSAA disabled or 2x on High tier, Dynamic Resolution Scaling.
   - Single shadow-casting directional sun with 1024px shadow cascade (35m shadow distance).
   - Static Batching for fort walls/bunkers; GPU Instancing for trees, rocks, and grass tufts.
2. Memory & Asset Compression:
   - ASTC 6x6 for diffuse/albedo textures; ASTC 4x4 for UI icons and normal maps.
   - Pre-warmed Object Pools for bullets, tracers, hit sparks, shell casings, and damage popups.
   - Addressables per-map asset bundles (Jaipur Dunes, Goa Coast, Ladakh Ridge) for lean APK size.
3. CPU & Battery Discipline:
   - AI perception and NavMesh repathing throttled to 5 Hz (staggered across frames).
   - Zero heap allocations inside Update() / FixedUpdate() loops (cached RaycastHit[] buffers).
   - Application.targetFrameRate = 60 with Graphics Tier selector (Low / Medium / High).`,
  },
];
