/*
 * VUEngine Core
 *
 * © Jorge Eremiev <jorgech3@gmail.com> and Christian Radke <c.radke@posteo.de>
 *
 * For the full copyright and license information, please view the LICENSE file
 * that was distributed with this source code.
 */

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// INCLUDES
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#include <Body.h>
#include <DebugConfig.h>
#include <Printer.h>
#include <VirtualList.h>
#include <VirtualNode.h>

#include "BodyManager.h"

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DECLARATIONS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

friend class Body;
friend class Clock;
friend class VirtualNode;
friend class VirtualList;

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' PUBLIC METHODS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::constructor()
{
	// Always explicitly call the base's constructor 
	Base::constructor();

	this->gravity.x = 0;
	this->gravity.y = 0;
	this->gravity.z = 0;
	this->axisesWithGravity = __NO_AXIS;

	this->remainingSkipCycles = 0;
	this->skipCycles = 0;

	this->frictionCoefficient = 0;
	this->timeScale = __1I_FIXED;
	this->cycle = 0;

	BodyManager::setTimeScale(this, __1I_FIXED);
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::destructor()
{
	// Always explicitly call the base's destructor 
	Base::destructor();
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

uint32 BodyManager::getType()
{
	return kPhysicsComponent;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::enable()
{
	Base::enable(this);
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::disable()
{
	Base::disable(this);
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

Body BodyManager::create(Entity owner, const BodySpec* bodySpec)
{
	if(NULL == bodySpec)
	{
		return NULL;
	}

	return new Body(owner, bodySpec);
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::reset()
{
	this->cycle = 0;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::update()
{
	if(__TARGET_FPS < ++this->cycle)
	{
		this->cycle = 1;
	}

	if(__1I_FIXED > this->timeScale)
	{
		if(__F_TO_FIXED(0.5f) < this->timeScale)
		{
			if(++this->remainingSkipCycles > this->skipCycles)
			{
				this->remainingSkipCycles = 0;
				return;
			}
		}
		else
		{
			if(++this->remainingSkipCycles <= this->skipCycles)
			{
				return;
			}

			this->remainingSkipCycles = 0;
		}
	}

	for(VirtualNode node = this->components->head, nextNode = NULL; NULL != node; node = nextNode)
	{
		nextNode = node->next;

		Body body = Body::safeCast(node->data);

		NM_ASSERT(!isDeleted(body), "BodyManager::update: deleted body");

		if(body->deleteMe)
		{
			VirtualList::removeNode(this->components, node);

			delete body;
			continue;
		}

		if(!body->awake)
		{
			continue;
		}

		if
		(
			__NO_AXIS != (body->axisSubjectToGravity & this->axisesWithGravity)
			&&
			Entity::isSubjectToGravity(body->owner, this->gravity)
		)
		{
			// Put the axises at rest in accelerated movement so the body's cached gravity acts on them.
			// Gravity must not be added as a force too, or it would be applied twice on that cycle.
			uint16 gravitySensibleAxis =
				body->axisSubjectToGravity & this->axisesWithGravity & ~Body::getMovementOnAllAxis(body);

			Body::applyGravity(body, gravitySensibleAxis);
		}

		Body::update(body, this->cycle, __PHYSICS_TIME_ELAPSED_STEP);
	}
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::setTimeScale(fixed_t timeScale)
{
	this->timeScale = timeScale;

	if(this->timeScale > __1I_FIXED)
	{
		this->timeScale = __1I_FIXED;
	}
	else if(0 >= timeScale)
	{
		this->timeScale = __F_TO_FIXED(0.1f);
	}

	this->remainingSkipCycles = 0;
	this->skipCycles = 0;

	if(__F_TO_FIXED(0.5f) < this->timeScale)
	{
		uint32 gameFramesPerSecond = __TARGET_FPS / __PHYSICS_TIME_ELAPSED_DIVISOR;
		fixed_t targetUpdatesPerSecond = __FIXED_MULT(__I_TO_FIXED(gameFramesPerSecond), this->timeScale);
		fixed_t targetSkipsPerSecond = __I_TO_FIXED(gameFramesPerSecond) - targetUpdatesPerSecond;

		if(targetSkipsPerSecond)
		{
			this->skipCycles = __FIXED_TO_I(__FIXED_DIV(targetUpdatesPerSecond, targetSkipsPerSecond) + __05F_FIXED);
		}
	}
	else
	{
		this->skipCycles = __FIXED_TO_I(__FIXED_DIV(__1I_FIXED, this->timeScale) - __1I_FIXED + __05F_FIXED);
	}
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

uint32 BodyManager::getTimeScale()
{
	return this->timeScale;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::setGravity(Vector3D gravity)
{
	this->gravity = gravity;

	this->axisesWithGravity =
		(0 != gravity.x ? __X_AXIS : __NO_AXIS) | (0 != gravity.y ? __Y_AXIS : __NO_AXIS) | (0 != gravity.z ? __Z_AXIS : __NO_AXIS);

	Body::setGlobalGravity(this->gravity);

	// Bodies cache their gravity, so they must recompute it
	for(VirtualNode node = this->components->head; NULL != node; node = node->next)
	{
		Body::refreshGravity(Body::safeCast(node->data));
	}
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

Vector3D BodyManager::getGravity()
{
	return this->gravity;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

void BodyManager::setFrictionCoefficient(fixed_t frictionCoefficient)
{
	this->frictionCoefficient = frictionCoefficient;

	Body::setGlobalFrictionCoefficient(this->frictionCoefficient);

	// Bodies cache their friction force, so they must recompute it
	for(VirtualNode node = this->components->head; NULL != node; node = node->next)
	{
		Body::refreshFriction(Body::safeCast(node->data));
	}
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

fixed_t BodyManager::getFrictionCoefficient()
{
	return this->frictionCoefficient;
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

#ifndef __SHIPPING
/*
 * Print status
 *
 * @param x
 * @param y
 */
void BodyManager::print(int32 x, int32 y)
{
	Printer::text("PHYSICS STATUS", x, y++, NULL);
	Printer::text("Registered bodies:     ", x, ++y, NULL);

	Printer::int32(VirtualList::getCount(this->components), x + 19, y++, NULL);

	for(VirtualNode node = this->components->head; y < 28 && NULL != node; y++, node = node->next)
	{
		Printer::text("                         ", x, ++y, NULL);
		Printer::text(__GET_CLASS_NAME((Body::safeCast(node->data))->owner), x, y, NULL);
	}

	Printer::text("                         ", x, y, NULL);
}
#endif

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
