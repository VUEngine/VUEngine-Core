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

#include <AnimationController.h>
#include <AnimationCoordinatorFactory.h>
#include <AnimationInspectorState.h>
#include <MutatorManager.h>
#include <BgmapSprite.h>
#include <BgmapTextureManager.h>
#include <Body.h>
#include <BodyManager.h>
#include <Camera.h>
#include <Communications.h>
#include <TileSetManager.h>
#include <Clock.h>
#include <ClockManager.h>
#include <ColliderManager.h>
#include <Debug.h>
#include <DebugConfig.h>
#include <DebugState.h>
#include <FrameBuffers.h>
#include <Error.h>
#include <FrameRate.h>
#include <GameState.h>
#include <Hardware.h>
#include <Keypad.h>
#include <MBgmapSprite.h>
#include <MemoryPool.h>
#include <MessageDispatcher.h>
#include <ObjectSprite.h>
#include <ObjectTextureManager.h>
#include <Optics.h>
#include <ParamTableManager.h>
#include <Printer.h>
#include <Profiler.h>
#include <SoundManager.h>
#include <SoundTrack.h>
#include <SpriteManager.h>
#include <SRAM.h>
#include <Stage.h>
#include <StageEditor.h>
#include <StageEditorState.h>
#include <State.h>
#include <StateMachine.h>
#include <Stopwatch.h>
#include <StopwatchManager.h>
#include <SoundTest.h>
#include <Telegram.h>
#include <ToolState.h>
#include <Timer.h>
#include <UIContainer.h>
#include <Utilities.h>
#include <VirtualList.h>
#include <DisplayUnit.h>
#include <SoundUnit.h>
#include <VUEngine.h>
#include <WireframeManager.h>

#include "Singleton.h"

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' DATA
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

// Authorization lists of core's singletons: the classes (and their subclasses) that may get each instance.
// The core owns the lists of every singleton it declares, including those the platform implements (DisplayUnit,
// FrameBuffers, SoundUnit, Timer); Hardware::secure registers those the platform declares. Camera and VUEngine
// are open to everybody.
#ifndef __RELEASE

const ClassPointer AnimationCoordinatorFactoryAuthorizedClasses[] =
{
	typeofclass(AnimationController),
	typeofclass(Sprite),
	typeofclass(VUEngine),
	NULL
};

const ClassPointer TileSetManagerAuthorizedClasses[] =
{
	typeofclass(TileSet),
	typeofclass(Printer),
	typeofclass(Stage),
	typeofclass(SpriteManager),
	NULL
};

const ClassPointer ClockManagerAuthorizedClasses[] =
{
	typeofclass(Clock),
	typeofclass(VUEngine),
	NULL
};

const ClassPointer MessageDispatcherAuthorizedClasses[] =
{
	typeofclass(GameState),
	NULL
};

const ClassPointer PrintingAuthorizedClasses[] =
{
#ifdef __TOOLS
	typeofclass(Debug),
	typeofclass(SoundTest),
#endif
	typeofclass(SpriteManager),
	NULL
};

const ClassPointer StopwatchManagerAuthorizedClasses[] =
{
	typeofclass(GameState),
	typeofclass(Stopwatch),
	typeofclass(VUEngine),
	NULL
};

const ClassPointer FrameBuffersAuthorizedClasses[] =
{
	typeofclass(Hardware),
	typeofclass(VUEngine),
	NULL
};

const ClassPointer SoundUnitAuthorizedClasses[] =
{
	typeofclass(Hardware),
	typeofclass(SoundManager),
	typeofclass(SoundTrack),
	typeofclass(VUEngine),
	NULL
};

// Not registered (these singletons aren't secured)
const ClassPointer SoundManagerAuthorizedClasses[] =
{
	typeofclass(GameState),
#ifdef __TOOLS
	typeofclass(SoundTest),
const ClassPointer CommunicationsAuthorizedClasses[] =
{
	typeofclass(VUEngine),
	NULL
};

const ClassPointer KeypadAuthorizedClasses[] =
{
	typeofclass(GameState),
	typeofclass(Hardware),
	typeofclass(ToolState),
	typeofclass(VUEngine),
	NULL
};

#endif
	typeofclass(Timer),
	typeofclass(VUEngine),
	NULL
};

#endif

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
// CLASS' PUBLIC STATIC METHODS
//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

static void Singleton::secure()
{
#ifndef __RELEASE
	AnimationCoordinatorFactory::secure(&AnimationCoordinatorFactoryAuthorizedClasses);
	TileSetManager::secure(&TileSetManagerAuthorizedClasses);
	ClockManager::secure(&ClockManagerAuthorizedClasses);
	MessageDispatcher::secure(&MessageDispatcherAuthorizedClasses);
	StopwatchManager::secure(&StopwatchManagerAuthorizedClasses);
	FrameBuffers::secure(&FrameBuffersAuthorizedClasses);
	SoundUnit::secure(&SoundUnitAuthorizedClasses);

	// Then the singletons the platform declares, and the game's (and additions to the lists above)
	Hardware::secure();
	secureGameSingletons();
#endif
}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————

/// Default for games that don't register any authorization list
__attribute__((weak)) void secureGameSingletons(void)
{}

//——————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————————
