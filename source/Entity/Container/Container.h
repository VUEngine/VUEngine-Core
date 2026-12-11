/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef CONTAINER_H_
#define CONTAINER_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <Entity.h>
#include <stdarg.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// FORWARD DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

class VirtualList;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' MACROS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#define __MAX_CONTAINER_NAME_LENGTH			16

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class Container
///
/// Inherits from Entity
///
/// Adds parenting cababilities to entities.
/// Ownership: a container owns its children; deleting it deletes them. Deletion is deferred: deleteMyself and
/// removeChild(child, true) only mark the child, and it is deleted when an ancestor purges its children.
/// Contract: the containers form trees, so no container is its own ancestor; and a child marked for deletion
/// is never reported as live (the queries skip it, and it can't be added anywhere else). A precondition
/// violation (a NULL argument, adding a container to itself or to one of its descendants, adding a child marked
/// for deletion, removing a container that isn't a child, a negative position) is reported with NM_ASSERT in
/// non-release builds, and refused safely in every build (the method returns NULL or false and leaves the
/// tree as it was). Deleting a child with delete instead of deleteMyself is reported too; in release builds,
/// the destructor detaches the child from its parent first. Asking for something that isn't there (an absent
/// id or name, a position past the end, the ancestor of a root) is not a violation: the answer is NULL or
/// false. Deleting a child that is already marked for deletion is harmless: it is deleted once.
abstract class Container : Entity
{
	/// @protectedsection

	/// Container of which this one is a child
	Container parent;

	/// Linked list of child containers
	/// The VB's CPU doesn't have data cache, so there
	/// is not a good reason to loose generality
	VirtualList children;

	/// 3D local transformation
	Transformation localTransformation;

	/// Container's name
	char* name;
	
	/// Container's internal id, set by the engine
	int16 internalId;

	/// Axises around which to rotate the container when syncronizing with body
	int8 axisForSynchronizationWithBody;

	/// If true, the parent will delete this container when appropriate
	bool deleteMe:1;

	// Flag to prevent the same container from making ready multiple times
	bool ready:1;

	// Flag to prevent the container from being streamed out when out of the camera's reach
	bool dontStreamOut:1;
	
	/// Flag to mark the container (and its children) as non visible
	bool hidden:1;

	/// Flag to purge children
	bool pendingChildrenPurging:1;

	/// Internal ID for the next child that arrives without one (see addChild and reserveChildId). It's the last
	/// field on purpose: in Actor and its subclasses it takes the padding before Actor's first field, so their
	/// size doesn't change
	int16 nextChildId;

	/// @publicsection

	/// Class' constructor
	/// @param internalId: ID to keep track internally of the new instance: one reserved from its future parent
	/// with reserveChildId, or a negative value to let the parent assign one when it adds it
	/// @param name: Name to assign to the new instance
	void constructor(int16 internalId, const char* const name);

	/// Set the direction towards which the object must move.
	/// @param direction: Pointer to a direction vector
	override void setDirection(const Vector3D* direction);

	/// Make this instance visible.
	override void show();

	/// Make this instance invisible.
	override void hide();

	/// Set this instance's transparency effects.
	/// @param transparency: Transparecy effect (__TRANSPARENCY_NONE, __EVEN or __ODD)
	override void setTransparency(uint8 transparency);

	/// Set the container's position.
	/// @param position: 3D vector defining the object's new position
	override void setPosition(const Vector3D* position);

	/// Set the container's rotation.
	/// @param rotation: Rotation
	override void setRotation(const Rotation* rotation);

	/// Set the container's scale.
	/// @param scale: Scale
	override void setScale(const Scale* scale);

	/// Set the normalized direction towards where the container faces.
	/// @param normalizedDirection: New facing direction with is components normalized
	void setNormalizedDirection(NormalizedDirection normalizedDirection);

	/// Retrieve the normalized direction towards where the container faces.
	/// @return Container's facing direction with is components normalized
	NormalizedDirection getNormalizedDirection();

	/// Delete this container when appropriate: if it has a parent, the parent deletes it on its next purge;
	/// if it doesn't, it is deleted right away. Calling it again before the purge does nothing.
	/// Containers must not be deleted with delete, nor created directly, by the client code.
	void deleteMyself();

	/// Retrieve the container's internal id used by the engine to keep track of it.
	/// Internal IDs are unique among siblings: each container numbers its own children (they aren't related to
	/// the parent's ID, and aren't unique across the whole tree).
	/// @return Container's internal id (negative if it has none yet: it gets one when added to a container)
	int16 getInternalId();

	/// Take the next internal ID this container gives its children, for a child that needs it before it is
	/// created (the stage's streaming, for example). Children that arrive without an ID get one in addChild.
	/// The numbers go up to 32767, then start again from 0; they're never negative.
	/// @return Internal ID for a future child
	int16 reserveChildId();

	/// Set the container's name.
	/// @param name: Name to assign to the instance
	void setName(const char* const name);

	/// Retrive the container's name.
	/// @return Pointer to the container's name
	const char* getName();

	/// Set the streaming effects on this container.
	/// @param streamOut: If false, this container won't be streamed out when
	/// outside of the camera's reach
	void streamOut(bool streamOut);

	/// Retrieve this container's parent container.
	/// @return Parent container
	Container getParent();

	/// Add a container as a child.
	/// Takes ownership of the child: it is deleted along with this container. If the child already
	/// has a parent, it is removed from it first. Adding a child it already has does nothing.
	/// @param child: Container to be added as a child (not NULL, not this container nor one of its ancestors,
	/// not marked for deletion)
	void addChild(Container child);

	/// Reomve a child container for this container's children list.
	/// A child already marked for deletion is ignored.
	/// @param child: Container to be remove as a child (not NULL; a child of this container)
	/// @param deleteChild: If true, the child will be deleted in the next game cycle. If false, ownership
	/// passes to the caller, who must add the child to another container or call deleteMyself on it
	void removeChild(Container child, bool deleteChild);

	/// Force the destruction of all children marked to be deleted.
	/// @return True if a children is destroyed
	bool purgeChildren();

	/// Retrieve the linked list of children that are instances of the provided class.
	/// @param classPointer: Pointer to the class to use as search criteria. Usage: typeofclass(ClassName)
	/// @param children: Linked list (not NULL) to be filled with the children that meed the search criteria 
	/// (it is externally allocated and must be externally deleted; the children in it are still owned by
	/// this container, so delete the list, not its data)
	/// @return True if one or more children met the search criteria; false otherwise
	bool getChildren(ClassPointer classPointer, VirtualList children);
	
	/// Retrieve a child of this container whose internal ID equals the provided one.
	/// @param id: Internal ID to look for
	/// @return Child container whose ID matches the provided one (NULL if none); still owned by this container
	Container getChildById(int16 id);

	/// Find a child with the provided name.
	/// @param childName: Name to look for (not NULL)
	/// @param recursive: If true, the seach extends to grand children, grand grand children, etc.
	/// @return The first child container whose name equals the provided one (NULL if none); still owned
	/// by its parent
	Container getChildByName(const char* childName, bool recursive);

	/// Retrieve the child at the provided position in the linked list of children.
	/// @param position: Position in the linked list of children (not negative)
	/// Children marked for deletion (waiting for the purge) are skipped.
	/// @return The child container at the provided position (NULL if none); still owned by this container
	Container getChildAtPosition(int16 position);

	/// Retrieve the amount of children of this container, not counting those marked for deletion.
	/// @return Amount of children of this container
	int32 getChildrenCount();

	/// Retrieve the first ancestor.
	/// @return The root of the container's tree (NULL if the container has no parent)
	Container getFirstAncestor();

	/// Find a relative in the whole hierarchy of containers with the provided name.
	/// @param relativeName: Name to look for (not NULL)
	/// @return The first container whose name equals the provided one (NULL if none, or if this container has
	/// no parent)
	Container getRelativeByName(const char* relativeName);

	/// Update the children of this container.
	void updateChildren();

	/// Invalidate the transformation to force it to be recomputed in the next
	/// game cycle.
	void invalidateTransformation();

	/// Apply the transformations to this container's children.
	/// @param invalidateTransformationFlag: Flag that determines which transfomation's components 
	/// must be recomputed
	void transformChildren(uint8 invalidateTransformationFlag);

	/// Propagate a command to the container's children.
	/// @param command: Method that handles the message
	/// @param ...: Variable arguments list depending on the command
	/// @return The result that the provided message handler returns
	void propagateCommand(uint32 command, ...);

	/// Propagate an integer message through the whole parenting hierarchy (children, grand children, etc.).
	/// @param propagatedMessageHandler: Method that handles the message (not NULL)
	/// @param ...: Variable arguments list depending on the message
	/// @return The result that the provided message handler returns
	bool propagateMessage(bool (*propagatedMessageHandler)(void*, va_list), ...);

	/// Generic integer message propagator
	/// @param args: Variable list of propagated arguments
	bool onPropagatedMessage(va_list args);

	/// Propagate a string through the whole parenting hierarchy (children, grand children, etc.).
	/// @param propagatedMessageHandler: Method that handles the string (not NULL)
	/// @param ...: Variable arguments list depending on the string
	/// @return The result that the provided string handler returns
	bool propagateString(bool (*propagatedMessageHandler)(void*, va_list), ...);

	/// Generic string propagator
	/// @param args: Variable list of propagated arguments
	bool onPropagatedString(va_list args);

	/// Displace the container.
	/// @param translation: Displacement to be added to the container's position
	void translate(const Vector3D* translation);

	/// Rotate the container.
	/// @param rotation: Rotation to be added to the container's rotation
	void rotate(const Rotation* rotation);

	/// Scale the container.
	/// @param scale: Scale to be applied to the container's scale
	void scale(const Scale* scale);

	/// Retrieve the local position.
	/// @return Pointer to the local transformation's position
	const Vector3D* getLocalPosition();

	/// Retrieve the local rotation.
	/// @return Pointer to the local transformation's rotation
	const Rotation* getLocalRotation();

	/// Retrieve the local scale.
	/// @return Pointer to the local transformation's scale
	const Scale* getLocalScale();

	/// Set the local position.
	/// @param position: New local position
	virtual void setLocalPosition(const Vector3D* position);

	/// Set the local rotation.
	/// @param rotation: New local rotation
	virtual void setLocalRotation(const Rotation* rotation);

	/// Set the local scale.
	/// @param scale: New local scale
	virtual void setLocalScale(const Scale* scale);

	/// Make the container ready to start operating once it has been completely intialized.
	/// @param recursive: If true, the ready call is propagated to its children, grand children, etc.
	virtual void ready(bool recursive);

	/// Compute the container's global transformation.
	/// @param environmentTransform: Reference environment for the local transformation
	/// @param invalidateTransformationFlag: Flag that determines which transfomation's components 
	/// must be recomputed
	virtual void transform(const Transformation* environmentTransform, uint8 invalidateTransformationFlag);

	/// Update this instance's logic.
	virtual void update();

	/// Prepare to suspend this instance's logic.
	virtual void suspend();

	/// Prepare to resume this instance's logic.
	virtual void resume();

	/// Default command handler.
	/// @param command: Propagated command
	/// @param args: Variable arguments list depending on the command to handle
	virtual void handleCommand(int32 command, va_list args);

	/// Default interger message handler for propagateMessage
	/// @param message: Propagated integer message
	/// @return True if the propagation must stop; false if the propagation must reach other containers
	virtual bool handlePropagatedMessage(int32 message);

	/// Default string handler for propagateString
	/// @param string: Propagated string
	/// @return True if the propagation must stop; false if the propagation must reach other containers
	virtual bool handlePropagatedString(const char* string);
}

#endif
