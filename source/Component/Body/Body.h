/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef BODY_H_
#define BODY_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <Component.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// FORWARD DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

class Entity;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' MACROS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#define __NO_MOVEMENT						0x00
#define __UNIFORM_MOVEMENT					0x01
#define __ACCELERATED_MOVEMENT 				0x20

#define __BODY_MIN_MASS						__F_TO_FIXED(0.01f)
#define __BODY_MAX_MASS						__I_TO_FIXED(1)

#define __PHYSICS_TIME_ELAPSED_STEP			__FIX7_9_EXT_DIV(__1I_FIX7_9_EXT, __FIX7_9_EXT_DIV(__I_TO_FIX7_9_EXT(__TARGET_FPS), \
											__I_TO_FIX7_9_EXT(__PHYSICS_TIME_ELAPSED_DIVISOR)))

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DATA
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Struct that specifies the physical properties of bodies
/// @memberof Body
typedef struct BodySpec
{
	/// Component spec
	ComponentSpec componentSpec;

	/// Flag to create or not a body
	bool createBody;

	/// Mass
	fixed_t mass;

	/// Friction coefficient
	fixed_t frictionCoefficient;

	/// Bounciness
	fixed_t bounciness;

	/// Maximum velocity
	Vector3D maximumVelocity;

	/// Maximum speed
	fixed_t maximumSpeed;

	/// Axises on which the body is subject to gravity
	uint16 axisSubjectToGravity;

	/// Axises around which to rotate the owner when syncronizing with body
	uint16 axisForSynchronizationWithBody;

} BodySpec;

/// A Body spec that is stored in ROM
/// @memberof Body
typedef const BodySpec BodyROMSpec;

/// 3D Vector struct for higher decimal precision
/// @memberof Body
typedef struct Vector3DPlus
{
	fix7_9_ext x;
	fix7_9_ext y;
	fix7_9_ext z;

} Vector3DPlus;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class Body
///
/// Inherits from Component
///
/// Implements newtonian physics.
class Body : Component
{
	/// @protectedsection

	/// Spatial position at higher decimal precision
	Vector3DPlus internalPosition;

	/// Velocity vector at higher decimal precision
	Vector3DPlus internalVelocity;

	/// Spatial position
	Vector3D position;

	/// Velocity vector
	Vector3D velocity;

	// Direction vector
	Vector3D direction;

	/// Maximum velocity
	Vector3D maximumVelocity;

	/// Gravity affecting the body
	Vector3D gravity;

	/// External applied force
	Vector3D externalForce;

	/// Friction surrounding object
	Vector3D friction;

	/// Total normal forces applied to the body
	Vector3D totalNormal;

	/// List of normal for the forces affecting the body
	VirtualList normals;

	/// Body's movement type on each axis
	MovementType movementType;

	/// Flags for the acceleration state of the body on each axis
	Vector3DFlag accelerating;

	/// If not true, the body skips physical simulations
	bool awake;

	/// If true, the body informs its owner of its change in movement state
	bool sendMessages;

	/// If true, the movement of the body is independent on each axis
	bool movesIndependentlyOnEachAxis;

	/// Number of cycles to skip physical simulations to slow down physics
	int8 skipCycles;

	/// Number of skiped cycles
	int8 skipedCycles;

	/// Axises on which the body is subject to gravity
	uint16 axisSubjectToGravity;

	/// Axises around which to rotate the owner when syncronizing with body
	uint16 axisForSynchronizationWithBody;

	/// Speed magnitude
	fixed_t speed;

	/// Cache to determine if speeding up or slowing down
	fixed_t previousSpeed;

	/// Maximum speed
	fixed_t maximumSpeed;

	/// Body's bounciness factor
	fixed_t bounciness;

	/// Friction coefficient of the body
	fixed_t frictionCoefficient;

	/// Friction coefficient of the body's surroundings
	fixed_t surroundingFrictionCoefficient;

	/// Friction force's magnitude
	fixed_t totalFrictionCoefficient;

	/// Total friction force magnitude affecting the body
	fixed_t frictionForceMagnitude;

	/// Body's mass
	fixed_t mass;

	/// @publicsection

	/// Set the current global gravity.
	/// @param gravity: Gravity to set in the current physical world
	static void setGlobalGravity(Vector3D gravity);

	/// Set the world's friction coefficient. Existing bodies keep their cached friction force until
	/// refreshFriction is called on them.
	/// @param frictionCoefficient: World's friction coefficient
	static void setGlobalFrictionCoefficient(fixed_t frictionCoefficient);

	/// Retrieve the time that passes between each physical simulation step.
	/// @return The time that passes between each physical simulation step
	static fixed_t getElapsedTimeStep();

	/// Compute the instantaneous speed caused by the provided physical properties.
	/// @param forceMagnitude: Magnitude of the applied force
	/// @param gravity: Gravity acceleration vector that affects the resulting speed
	/// @param mass: The mass that will aquire the computed speed
	/// @param friction: Friction affecting the mass that will aquire the computed speed
	/// @param maximumSpeed: Maximum value that the computated speed can reach
	/// @return The instantaneous speed caused by the provided physical properties
	static fixed_t computeInstantaneousSpeed
	(
		fixed_t forceMagnitude, fixed_t gravity, fixed_t mass, fixed_t friction, fixed_t maximumSpeed
	);

	/// Class' constructor
	/// @param owner: Entity to which the body attaches to
	/// @param bodySpec: Struct that specifies the physical properties of bodies
	void constructor(Entity owner, const BodySpec* bodySpec);

	/// Handle a command.
	/// @param command: Command to handle
	/// @param args: Variable arguments list depending on the command to handle
	override void handleCommand(int32 command, va_list args);

	/// Clear the body's state.
	void reset();

	/// Remove any normal vector affecting the body belonging to the provided referent.
	/// @param referent: Normal vector affecting the body's owner
	void clearNormal(ListenerObject referent);

	/// Update the physics simulation on the body.
	/// @param cycle: Cycle number during the current second
	/// @param elapsedTime: Elapsed time since the last call to this method
	void update(uint16 cycle, fix7_9_ext elapsedTime);

	/// Apply a force to the body.
	/// @param force: Force to be applied
	uint8 applyForce(const Vector3D* force);

	/// Put the body in accelerated movement on the provided axises so gravity acts on them.
	/// Gravity itself is not added as a force; the movement update applies the cached gravity.
	/// @param axises: Axises on which gravity must start to act
	void applyGravity(uint16 axises);

	/// Recompute the cached gravity from the world's gravity and the axises subject to it, and the friction
	/// force, which depends on the weight when the body touches nothing.
	void refreshGravity();

	/// Recompute the cached friction force from the world's friction coefficient.
	void refreshFriction();

	/// Make the body to bounce on the profixed plane according to the provided friction and bounciness.
	/// @param bounceReferent: Referent of the normal to the plane on which the body has to bounce
	/// @param bouncingPlaneNormal: Normal of the plane on which the body has to bounce
	/// @param frictionCoefficient: Friction coefficient of the bounce referent
	/// @param bounciness: Bounciness coefficient of the bounce referent
	void bounce
	(
		ListenerObject bounceReferent, Vector3D bouncingPlaneNormal, fixed_t frictionCoefficient,
		fixed_t bounciness
	);

	/// Stop the body's movement on the speficied axis.
	/// @param axis: Flag indicating the axises on which the movement has to stop
	/// @return Flag indicatiing the actual axises on which the body's movement stopped
	uint16 stopMovement(uint16 axis);

	/// Set a constant velocity at which the body must move.
	/// @param velocity: Pointer to a velocity vector
	void setVelocity(const Vector3D* velocity);

	/// Retrieve the current velocity at which the body move.
	/// @return Pointer to the body's velocity vector
	const Vector3D* getVelocity();

	/// Set the direction towards which the body must move.
	/// @param direction: Pointer to a direction vector
	void setDirection(const Vector3D* direction);

	/// Retrieve the direction towards which the body is moving.
	const Vector3D* getDirection();

	/// Set the axises on which the body is subject to gravity.
	/// @param axisSubjectToGravity: Flag containing the axises on which the body is subject to gravity
	void setAxisSubjectToGravity(uint16 axisSubjectToGravity);

	/// Retrieve the axises on which the body is subject to gravity.
	/// @return Flag containing the axises on which the body is subject to gravity
	uint16 getAxisSubjectToGravity();

	/// Set the axises around which the owner's rotation must be synchronized.
	/// @param axisForSynchronizationWithBody: Flag containing the axises around which the owner must be subject 
	/// to rotation synchronization
	void setAxisForSynchronizationWithBody(uint16 axisForSynchronizationWithBody);

	/// Retrieve the axises around which the owner's rotation must be synchronized.
	/// @return Flag containing the axises around which the owner is subject to rotation synchronization
	uint16 getAxisForSynchronizationWithBody();

	/// Set the body's bounciness factor.
	/// @param bounciness: Value to set as the body's bounciness factor (between 0 and 1)
	void setBounciness(fixed_t bounciness);

	/// Retrieve the body's bounciness factor.
	/// @return Body's bounciness factor
	fixed_t getBounciness();

	/// Set the body's friction coefficient.
	/// @param frictionCoefficient: Value to set as the body's friction coefficient (between 0 and
	/// __MAXIMUM_FRICTION_COEFFICIENT)
	void setFrictionCoefficient(fixed_t frictionCoefficient);

	/// Retrieve the body's friction coefficient.
	/// @return Body's friction coefficient
	fixed_t getFrictionCoefficient();

	/// Set the body's mass.
	/// @param mass: Value to set as the body's mass (between 0.01f and 1)
	void setMass(fixed_t mass);

	/// Retrieve the body's mass.
	/// @return Body's mass
	fixed_t getMass();

	/// Set the body's position.
	/// @param position: 3D vector defining the body's new position
	/// @param caller: Must be the body's owner; otherwise the call to this method doesn't have any effect
	void setPosition(const Vector3D* position, Entity caller);

	/// Retrieve the body's position.
	/// @return Pointer to the body's 3D vector defining its position
	const Vector3D* getPosition();

	/// Set the body's maximum velocity.
	/// @param maximumVelocity: 3D vector defining the body's maximum speed on each axis
	/// (only applicable when the body's movement is independent on each axis)
	void setMaximumVelocity(Vector3D maximumVelocity);

	/// Retrieve the body's maximum velocity.
	/// @return 3D vector defining the body's maximum speed on each axis
	/// (only applicable when the body's movement is independent on each axis)
	Vector3D getMaximumVelocity();

	/// Set the body's maximum speed.
	/// @param maximumSpeed: Maximum magnitude of the body's velocity
	void setMaximumSpeed(fixed_t maximumSpeed);

	/// Retrieve the body's maximum speed.
	/// @return Maximum magnitude of the body's velocity
	fixed_t getMaximumSpeed();

	/// Set the flag that enables or prevents the sending of messages to the body's owner about its state
	/// changes.
	/// @param value: If true, the body sends messages to its owner when its movement state changes
	void sendMessages(bool value);

	/// Set the number of cycles to wait before updating the physics simulations on the body.
	/// @param skipCycles: Number of cycles to skip physical simulations to slow down physics
	void setSkipCycles(int8 skipCycles);

	/// Set the body's friction coefficient of the its surroundings.
	/// @param surroundingFrictionCoefficient: Body's friction coefficient of the its surroundings
	void setSurroundingFrictionCoefficient(fixed_t surroundingFrictionCoefficient);

	/// Retrieve the body's current speed (velocity vector's magnitude).
	/// @return Body's current speed (velocity vector's magnitude)
	fixed_t getSpeed();

	/// Determines if the body is speeding up.
	/// @return True if speed is increasing
	bool isSpeedingUp();

	/// Determines if the body is slowing down.
	/// @return True if speed is decreasing
	bool isSlowingDown();

	/// Retrieve the body's current movement state
	/// @return Flag containing the body's current movement state on each axis
	uint16 getMovementOnAllAxis();

	/// Print the body's properties.
	/// @param x: Screen x coordinate where to print
	/// @param y: Screen y coordinate where to print
	void print(int32 x, int32 y);
}

#endif
