/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

#ifndef STATE_H_
#define STATE_H_

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <ListenerObject.h>

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// FORWARD DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

class Telegram;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATION
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Class State
///
/// Inherits from ListenerObject
///
/// Implements a behavioral model to be used in a finite state machine.
abstract class State : ListenerObject
{
	/// @publicsection

	/// Class's constructor
	void constructor();

	/// Class's destructor
	void destructor();

	/// Prepares the object to enter this state.
	/// @param owner: Object that is entering in this state
	virtual void start(ListenerObject owner);

	/// Updates the object in this state.
	/// @param owner: Object that is in this state
	virtual void update(ListenerObject owner);
	
	/// Prepares the object to exit this state.
	/// @param owner: Object that is exiting this state
	virtual void stop(ListenerObject owner);

	/// Prepares the object to become inactive in this state.
	/// @param owner: Object that is in this state
	virtual void pause(ListenerObject owner);

	/// Prepares the object to become active in this state.
	/// @param owner: Object that is in this state
	virtual void unpause(ListenerObject owner);

	/// Process a Telegram that was sent to the owner, on the owner's behalf.
	/// A state models its owner's behavior while it is active, so it also decides how the owner reacts
	/// to the messages addressed to it. This only happens if the owner forwards its messages to its
	/// StateMachine (StateMachine::handleMessage), as VUEngine does in its own handleMessage; the
	/// StateMachine then passes them to whichever state is current when each message is delivered,
	/// which is not necessarily the state that was current when it was sent.
	/// Messages addressed to the state itself (for example, sent with sendMessageToSelf) don't come
	/// here: they arrive in handleMessage, as for any other ListenerObject.
	/// @param owner: Object that is in this state and that received the message
	/// @param telegram: Telegram to process
	/// @return True if the message was processed
	virtual bool processMessage(ListenerObject owner, Telegram telegram);
}

#endif
