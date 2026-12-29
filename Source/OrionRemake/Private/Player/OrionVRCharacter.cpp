#include "Player/OrionVRCharacter.h"
#include "Camera/CameraComponent.h"
#include "MotionControllerComponent.h"
#include "Components/SphereComponent.h"
#include "Components/StaticMeshComponent.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "Net/UnrealNetwork.h"
#include "GameFramework/CharacterMovementComponent.h"

AOrionVRCharacter::AOrionVRCharacter()
{
	PrimaryActorTick.bCanEverTick = true;
	bReplicates = true;
	SetReplicateMovement(true);

	// VR Camera
	VRCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("VRCamera"));
	VRCamera->SetupAttachment(RootComponent);

	// Left controller
	LeftController = CreateDefaultSubobject<UMotionControllerComponent>(TEXT("LeftController"));
	LeftController->SetupAttachment(RootComponent);
	LeftController->SetTrackingMotionSource(FName("Left"));

	LeftHandMesh = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("LeftHandMesh"));
	LeftHandMesh->SetupAttachment(LeftController);

	LeftGrabSphere = CreateDefaultSubobject<USphereComponent>(TEXT("LeftGrabSphere"));
	LeftGrabSphere->SetupAttachment(LeftController);
	LeftGrabSphere->SetSphereRadius(12.0f);

	// Right controller
	RightController = CreateDefaultSubobject<UMotionControllerComponent>(TEXT("RightController"));
	RightController->SetupAttachment(RootComponent);
	RightController->SetTrackingMotionSource(FName("Right"));

	RightHandMesh = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("RightHandMesh"));
	RightHandMesh->SetupAttachment(RightController);

	RightGrabSphere = CreateDefaultSubobject<USphereComponent>(TEXT("RightGrabSphere"));
	RightGrabSphere->SetupAttachment(RightController);
	RightGrabSphere->SetSphereRadius(12.0f);

	// Movement defaults
	GetCharacterMovement()->MaxWalkSpeed = BaseMovementSpeed;
	GetCharacterMovement()->AirControl = 0.8f;
	GetCharacterMovement()->GravityScale = 0.6f;

	CurrentBoostFuel = MaxBoostFuel;
	bIsBoosting = false;
	bIsHoldingDisc = false;
	TeamIndex = -1;
}

void AOrionVRCharacter::BeginPlay()
{
	Super::BeginPlay();

	if (APlayerController* PC = Cast<APlayerController>(GetController()))
	{
		if (UEnhancedInputLocalPlayerSubsystem* Subsystem = ULocalPlayer::GetSubsystem<UEnhancedInputLocalPlayerSubsystem>(PC->GetLocalPlayer()))
		{
			if (VRInputMapping)
			{
				Subsystem->AddMappingContext(VRInputMapping, 0);
			}
		}
	}

	CurrentBoostFuel = MaxBoostFuel;
}

void AOrionVRCharacter::Tick(float DeltaTime)
{
	Super::Tick(DeltaTime);
	UpdateBoost(DeltaTime);

	// Track hand positions for throw velocity calculation
	if (LeftController)
	{
		LeftHandPositionHistory.Add(LeftController->GetComponentLocation());
		if (LeftHandPositionHistory.Num() > 10)
			LeftHandPositionHistory.RemoveAt(0);
	}
	if (RightController)
	{
		RightHandPositionHistory.Add(RightController->GetComponentLocation());
		if (RightHandPositionHistory.Num() > 10)
			RightHandPositionHistory.RemoveAt(0);
	}
}

void AOrionVRCharacter::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
	Super::SetupPlayerInputComponent(PlayerInputComponent);

	UEnhancedInputComponent* EIC = Cast<UEnhancedInputComponent>(PlayerInputComponent);
	if (!EIC) return;

	if (MoveAction) EIC->BindAction(MoveAction, ETriggerEvent::Triggered, this, &AOrionVRCharacter::OnMoveInput);
	if (TurnAction) EIC->BindAction(TurnAction, ETriggerEvent::Triggered, this, &AOrionVRCharacter::OnTurnInput);
	if (GripLeftAction) EIC->BindAction(GripLeftAction, ETriggerEvent::Triggered, this, &AOrionVRCharacter::OnGripLeft);
	if (GripRightAction) EIC->BindAction(GripRightAction, ETriggerEvent::Triggered, this, &AOrionVRCharacter::OnGripRight);
	if (TriggerLeftAction) EIC->BindAction(TriggerLeftAction, ETriggerEvent::Triggered, this, &AOrionVRCharacter::OnTriggerLeft);
	if (TriggerRightAction) EIC->BindAction(TriggerRightAction, ETriggerEvent::Triggered, this, &AOrionVRCharacter::OnTriggerRight);
	if (BoostAction)
	{
		EIC->BindAction(BoostAction, ETriggerEvent::Started, this, &AOrionVRCharacter::OnBoostStart);
		EIC->BindAction(BoostAction, ETriggerEvent::Completed, this, &AOrionVRCharacter::OnBoostEnd);
	}
}

void AOrionVRCharacter::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AOrionVRCharacter, TeamIndex);
	DOREPLIFETIME(AOrionVRCharacter, CosmeticLoadout);
	DOREPLIFETIME(AOrionVRCharacter, CurrentBoostFuel);
	DOREPLIFETIME(AOrionVRCharacter, bIsBoosting);
	DOREPLIFETIME(AOrionVRCharacter, bIsHoldingDisc);
}

void AOrionVRCharacter::OnMoveInput(const FInputActionValue& Value)
{
	FVector2D Input = Value.Get<FVector2D>();
	FVector Forward = VRCamera->GetForwardVector();
	Forward.Z = 0;
	Forward.Normalize();
	FVector Right = VRCamera->GetRightVector();
	Right.Z = 0;
	Right.Normalize();

	AddMovementInput(Forward, Input.Y);
	AddMovementInput(Right, Input.X);
}

void AOrionVRCharacter::OnTurnInput(const FInputActionValue& Value)
{
	float TurnVal = Value.Get<float>();
	AddControllerYawInput(TurnVal * 2.0f);
}

void AOrionVRCharacter::OnGripLeft(const FInputActionValue& Value)
{
	float Grip = Value.Get<float>();
	if (Grip > 0.7f)
		TryGrabDisc(EHandSide::Left);
}

void AOrionVRCharacter::OnGripRight(const FInputActionValue& Value)
{
	float Grip = Value.Get<float>();
	if (Grip > 0.7f)
		TryGrabDisc(EHandSide::Right);
}

void AOrionVRCharacter::OnTriggerLeft(const FInputActionValue& Value)
{
	if (bIsHoldingDisc && HoldingHand == EHandSide::Left)
		PerformThrow(EHandSide::Left);
}

void AOrionVRCharacter::OnTriggerRight(const FInputActionValue& Value)
{
	if (bIsHoldingDisc && HoldingHand == EHandSide::Right)
		PerformThrow(EHandSide::Right);
}

void AOrionVRCharacter::OnBoostStart(const FInputActionValue& Value)
{
	if (CurrentBoostFuel > 0.0f)
		ServerStartBoost();
}

void AOrionVRCharacter::OnBoostEnd(const FInputActionValue& Value)
{
	ServerStopBoost();
}

void AOrionVRCharacter::UpdateBoost(float DeltaTime)
{
	if (bIsBoosting)
	{
		CurrentBoostFuel -= DeltaTime * 20.0f;
		if (CurrentBoostFuel <= 0.0f)
		{
			CurrentBoostFuel = 0.0f;
			ServerStopBoost();
		}
		GetCharacterMovement()->MaxWalkSpeed = BoostSpeed;
	}
	else
	{
		CurrentBoostFuel = FMath::Min(CurrentBoostFuel + DeltaTime * 10.0f, MaxBoostFuel);
		GetCharacterMovement()->MaxWalkSpeed = BaseMovementSpeed;
	}
}

void AOrionVRCharacter::TryGrabDisc(EHandSide Hand)
{
	USphereComponent* GrabSphere = (Hand == EHandSide::Left) ? LeftGrabSphere : RightGrabSphere;
	TArray<AActor*> Overlapping;
	GrabSphere->GetOverlappingActors(Overlapping);

	for (AActor* Actor : Overlapping)
	{
		if (Actor->ActorHasTag(TEXT("Disc")))
		{
			ServerGrabDisc(Hand);
			return;
		}
	}
}

void AOrionVRCharacter::PerformThrow(EHandSide Hand)
{
	FVector ThrowVel = CalculateThrowVelocity(Hand);
	float Power = ThrowVel.Size();
	FVector Dir = ThrowVel.GetSafeNormal();
	ServerThrowDisc(Dir, Power);
}

FVector AOrionVRCharacter::CalculateThrowVelocity(EHandSide Hand) const
{
	const TArray<FVector>& History = (Hand == EHandSide::Left) ? LeftHandPositionHistory : RightHandPositionHistory;
	if (History.Num() < 2) return FVector::ForwardVector * 1000.0f;

	FVector Recent = History.Last();
	FVector Earlier = History[FMath::Max(0, History.Num() - 5)];
	FVector Velocity = (Recent - Earlier) / (5.0f * GetWorld()->GetDeltaSeconds());

	float MinSpeed = 500.0f;
	float MaxSpeed = 3000.0f;
	float Speed = FMath::Clamp(Velocity.Size(), MinSpeed, MaxSpeed);

	return Velocity.GetSafeNormal() * Speed;
}

void AOrionVRCharacter::ServerGrabDisc_Implementation(EHandSide Hand)
{
	bIsHoldingDisc = true;
	HoldingHand = Hand;
	MulticastOnDiscCatch();
}

void AOrionVRCharacter::ServerThrowDisc_Implementation(FVector Direction, float Power)
{
	bIsHoldingDisc = false;
	MulticastOnDiscThrow(Direction, Power);
}

void AOrionVRCharacter::ServerStartBoost_Implementation()
{
	bIsBoosting = true;
}

void AOrionVRCharacter::ServerStopBoost_Implementation()
{
	bIsBoosting = false;
}

void AOrionVRCharacter::MulticastOnDiscCatch_Implementation()
{
	// Play catch haptics + VFX. Override in Blueprint.
}

void AOrionVRCharacter::MulticastOnDiscThrow_Implementation(FVector Direction, float Power)
{
	// Play throw haptics + VFX. Override in Blueprint.
}

void AOrionVRCharacter::ApplyCosmeticLoadout(const FString& Loadout)
{
	CosmeticLoadout = Loadout;
	// Parse loadout JSON and apply meshes/materials. Override in Blueprint.
}
