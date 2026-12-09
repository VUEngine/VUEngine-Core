/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef VIRTUAL_CIRCULAR_LIST_H_
#define VIRTUAL_CIRCULAR_LIST_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <Object.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// FORWARD DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

class VirtualNode;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class VirtualCircularList
///
/// Inherits from Object
///
/// Implements a circular linked list of non fixed data type elements.
/// The list never owns its data: removing nodes, clearing or destroying the list leaves the data
/// untouched. Only deleteData deletes it.
/// Contract: the list never holds NULL data, so a NULL from front, back or the pops always means "empty".
/// A precondition violation (NULL data, a node from another list, a negative index, a NULL source list) is
/// reported with NM_ASSERT in non-release builds, and refused safely in every build (the method returns NULL
/// or false and leaves the list untouched). Asking for something that isn't there (popping an empty list,
/// removing data that isn't in the list, an index past the end) is not a violation: the answer is NULL,
/// false or -1, as each method says.
class VirtualCircularList : Object
{
	/// @protectedsection

	/// List's first node
	VirtualNode head;
	
	/// List's last element
	VirtualNode tail;

	/// @publicsection

	/// Class' constructor
	void constructor();

	/// Retrieve the first data element of the list.
	/// @return First data element (NULL if the list is empty)
	void* front();

	/// Retrieve the last data element of the list.
	/// @return Last data element (NULL if the list is empty)
	void* back();

	/// Retrieve the first node of the list.
	/// @return First node
	VirtualNode begin();

	/// Retrieve the last node of the list.
	/// @return Last node
	VirtualNode end();

	/// Retrieve the node that holds the provided data.
	/// @param data: Pointer to the data to look for
	/// @return Node that holds the provided data
	VirtualNode find(const void* const data);

	/// Retrieve the index of the node holding the provided data pointer.
	/// @param data: Pointer to the data to look for
	/// @return The index of the data in the linked list
	int32 getDataIndex(const void* const data);
	
	/// Retrieve the node at provided position within the list.
	/// @param index: Index within the list
	/// @return Node at the provided index (NULL if past the end). Precondition: index is not negative
	VirtualNode getNode(int32 index);

	/// Retrieve the index of the provided node.
	/// @param node: Node to look for
	/// @return The index of the node in the linked list
	int32 getNodeIndex(VirtualNode node);

	/// Retrieve the data at the provided index in the list.
	/// @param index: Index within the list
	/// @return Data at index in the linked list (NULL if past the end). Precondition: index is not negative
	void* getDataAtIndex(int32 index);

	/// Retrieve the number of nodes in the list.
	/// @return Number of nodes in the list
	int32 getCount();

	/// Add a new node to the start of the list with the provided data.
	/// The list stores the pointer but does not take ownership of the data.
	/// @param data: Pointer to the data to insert into the list. Precondition: not NULL
	/// @return Node holding the data
	VirtualNode pushFront(void* data);

	/// Add a new node to the end of the list with the provided data.
	/// The list stores the pointer but does not take ownership of the data.
	/// @param data: Pointer to the data to insert into the list. Precondition: not NULL
	/// @return Node holding the data
	VirtualNode pushBack(void* data);

	/// Add a new node to the list with the provided data after the provided node.
	/// The list stores the pointer but does not take ownership of the data.
	/// @param node: Reference node. Precondition: a node of this list
	/// @param data: Pointer to the data to insert into the list. Precondition: not NULL
	/// @return Node holding the data (NULL if a precondition doesn't hold)
	VirtualNode insertAfter(VirtualNode node, void* data);

	/// Add a new node to the list with the provided data before the provided node.
	/// The list stores the pointer but does not take ownership of the data.
	/// @param node: Reference node. Precondition: a node of this list
	/// @param data: Pointer to the data to insert into the list. Precondition: not NULL
	/// @return Node holding the data (NULL if a precondition doesn't hold)
	VirtualNode insertBefore(VirtualNode node, void* data);

	/// Remove the first node of the list. The data is not deleted.
	/// @return Pointer to the data hold by the removed node (NULL if the list is empty)
	void* popFront();

	/// Remove the last node of the list. The data is not deleted.
	/// @return Pointer to the data hold by the removed node (NULL if the list is empty)
	void* popBack();

	/// Remove the provided node from the list.
	/// @param node: Node to remove. Precondition: a node of this list (checked in every build, which walks the list)
	/// @return True if the node was successfully removed
	bool removeNode(VirtualNode node);

	/// Remove the provided data from the list.
	/// @param data: Pointer to the data to remove from the list
	/// @return True if the data was removed; false if it wasn't in the list (not a contract violation)
	bool removeData(const void* const data);
		
	/// Reverse the nodes of the list.
	void reverse();

	/// Copy the elements from the provided list.
	/// @param sourceList: List with the elements to copy. Precondition: not NULL, and not this list
	void copy(VirtualCircularList sourceList);

	/// Remove all the nodes from the list without deleting the data.
	void clear();

	/// Delete all the data and nodes from the list.
	/// Every element must have been allocated with new (an object or a dynamic struct),
	/// and nothing else may own it.
	void deleteData();
}

#endif
