/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef COMPONENT_MANAGER_H_
#define COMPONENT_MANAGER_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <stdarg.h>
#include <Component.h>
#include <Object.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// FORWARD DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

class ComponentManager;
class Entity;
class VirtualList;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class ComponentManager
///
/// Inherits from Object
///
/// Manages component instances.
/// The managers own the components; each component knows its owner, and the owner caches its own (see
/// Entity). The owner is notified once a component is fully created (Entity::registerComponent) and when it is
/// released (Entity::unregisterComponent), before the purge deletes it. Destruction is deferred: a destroyed
/// component is marked, and its manager deletes it on its next purge; destroying it again before that does
/// nothing. An owner can refuse a component before it is created (Entity::acceptsComponent).
/// Contract: a precondition violation (a NULL spec, component, owner where one is required, or list to fill;
/// a component of another owner; an invalid component type; a negative index) is reported with NM_ASSERT in
/// non-release builds, and refused safely in every build (NULL or false, and nothing changes). Asking for
/// something that isn't there (an index past the end, a type without components) is not a violation.
abstract class ComponentManager : ListenerObject
{
	/// @protectedsection

	/// List of components
	VirtualList components;

	/// @publicsection

	/// Create a component with the specified owner.
	/// @param owner: Owner of the component (can be NULL)
	/// @param componentSpec: Spec to initialize the new component (not NULL)
	/// @return Created component (NULL if the owner refused it)
	static Component createComponent(Entity owner, const ComponentSpec* componentSpec);

	/// Destroy a component from the specified owner.
	/// @param owner: Owner of the component (can be NULL), must match the component's owner
	/// @param component: Component to destroy (not NULL; ignored if it is already marked for deletion)
	static void destroyComponent(Entity owner, Component component);

	/// Add a component to the specified owner.
	/// @param owner: Object to which the components attach to (not NULL)
	/// @param componentSpec: Spec to initialize the new component (not NULL)
	/// @return Added component (NULL if the owner refused it)
	static Component addComponent(Entity owner, const ComponentSpec* componentSpec);

	/// Remove a component from the specified owner (the same as destroyComponent).
	/// @param owner: Object to which the components attach to, must match the component's owner
	/// @param component: Component to remove (not NULL; ignored if it is already marked for deletion)
	static void removeComponent(Entity owner, Component component);

	/// Add components to the specified owner.
	/// @param owner: Object to which the components attach to
	/// @param componentSpecs: Specs to initialize the new components
	/// @param componentType: Type of components to add
	static void addComponents(Entity owner, ComponentSpec** componentSpecs, uint32 componentType);

	/// Remove components from the specified owner.
	/// @param owner: Object to which the components attach to
	/// @param componentType: Type of components to remove
	static void removeComponents(Entity owner, uint32 componentType);

	/// Create all the components from the specified specs array and attache to the provided owner.
	/// @param owner: Object to which the components attach to
	/// @param componentSpecs: Specs to initialize the new components (not NULL; NULL terminated)
	static void createComponents(Entity owner, ComponentSpec** componentSpecs);

	/// Destroy all the components from the specified owner.
	/// The owner is notified (Entity::unregisterComponent) for each of them.
	/// @param owner: Object to which the components attach to
	static void destroyComponents(Entity owner);

	/// Retrieve a component of the given type at the desired position.
	/// @param owner: Object to which the components attach to
	/// @param componentType: Type of components to add
	/// @param componentIndex: Component's index according to their order of creation (not negative)
	/// @return Component at the provided index position (NULL if there are fewer components)
	static Component getComponentAtIndex(Entity owner, uint32 componentType, int16 componentIndex);

	/// Retrieve a list with the components of the provided type belonging to the provided owner.
	/// @param owner: Object to which the components attach to
	/// @param componentType: Type of components to add
	/// @param components: List to populate with the owner's compontents (not NULL)
	static void getComponents(Entity owner, uint32 componentType, VirtualList components);

	/// Retrieve the linked list of components that are instances of the provided class.
	/// @param owner: Object to which the components attach to
	/// @param classPointer: Pointer to the class to use as search criteria. Usage: typeofclass(ClassName)
	/// @param components: Linked list to be filled with the components that meed the search criteria 
	/// (not NULL; it is externally allocated and must be externally deleted)
	/// @param componentType: Type of components to retrieve
	/// @return True if one or more components met the search criteria; false otherwise
	static bool getComponentsOfClass(Entity owner, ClassPointer classPointer, VirtualList components, uint32 componentType);

	/// Retrieve the number of components belonging to the provided owner.
	/// @param owner: Object to which the components attach to
	/// @param componentType: Type of components to count
	/// @return Number of components belonging to the provided owner
	static uint16 getComponentsCount(Entity owner, uint32 componentType);

	/// Propagate a command to the components of the provided type.
	/// @param command: Command to propagate to all the components of the provided tyep
	/// @param owner: Owner of the components to command (all if NULL)
	/// @param componentType: Type of components towards which to propagate the command
	/// @param ...: Variable arguments list depending on the command
	static void propagateCommand(int32 command, Entity owner, uint32 componentType, ...);

	/// Compute the rightbox for the owner in base of its visual components.
	/// @param owner: Entity that the components attaches to
	/// @param rightBox: Rightbox to configure
	/// @return True if the owner has visual components; false otherwise
	static bool calculateRightBox(Entity owner, RightBox* rightBox);

	/// Class' constructor
	void constructor();

	/// Destroy all the manager's components
	void destroyAllComponents();

	/// Retrieve the compoment type that the manager manages.
	/// @return Component type
	virtual uint32 getType() = 0;

	/// Enable the manager.
	virtual void enable();

	/// Disable the manager.
	virtual void disable();

	/// Create a component with the provided spec.
	/// @param owner: Object to which the component will attach to
	/// @param componentSpec: Spec to use to initialize the component
	/// @return Created component
	virtual Component create(Entity owner, const ComponentSpec* componentSpec) = 0;

	/// Force the purging of deleted components.
	virtual void purgeComponents();
}

#endif
