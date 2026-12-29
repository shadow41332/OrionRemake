#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "InputActionValue.h"
#include "OrionVRCharacter.generated.h"

class UCameraComponent;
class UMotionControllerComponent;
class USphereComponent;
class UInputMappingContext;
class UInputAction;

UENUM(BlueprintType)
enum class EHandSide : uint8
{
	Left,
	Right
};

UCLASS()
class ORIONREMAKE_API AOrionVRCharacter : public ACharacter
{
	GENERATED_BODY()

public:
	AOrionVRCharacter();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaTime) override;
	virtual void SetupPlayerInputComponent(UInputComponent* PlayerInputComponent) override;
	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;

	// VR Components
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UCameraComponent* VRCamera;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UMotionControllerComponent* LeftController;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UMotionControllerComponent* RightController;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UStaticMeshComponent* LeftHandMesh;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UStaticMeshComponent* RightHandMesh;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	USphereComponent* LeftGrabSphere;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	USphereComponent* RightGrabSphere;

	// Team
	UPROPERTY(BlueprintReadWrite, Replicated)
	int32 TeamIndex;

	UPROPERTY(BlueprintReadOnly, Replicated)
	FString CosmeticLoadout;

	// Movement
	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite)
	float BaseMovementSpeed = 400.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite)
	float BoostSpeed = 800.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite)
	float MaxBoostFuel = 100.0f;

	UPROPERTY(BlueprintReadOnly, Replicated)
	float CurrentBoostFuel;

	UPROPERTY(BlueprintReadOnly, Replicated)
	bool bIsBoosting;

	// Disc interaction
	UPROPERTY(BlueprintReadOnly, Replicated)
	bool bIsHoldingDisc;

	UPROPERTY(BlueprintReadOnly)
	EHandSide HoldingHand;

	// Input
	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputMappingContext* VRInputMapping;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputAction* MoveAction;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputAction* TurnAction;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputAction* GripLeftAction;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputAction* GripRightAction;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputAction* TriggerLeftAction;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputAction* TriggerRightAction;

	UPROPERTY(EditDefaultsOnly, BlueprintReadOnly)
	UInputAction* BoostAction;

	// Functions
	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerGrabDisc(EHandSide Hand);

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerThrowDisc(FVector Direction, float Power);

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerStartBoost();

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerStopBoost();

	UFUNCTION(NetMulticast, Reliable)
	void MulticastOnDiscCatch();

	UFUNCTION(NetMulticast, Reliable)
	void MulticastOnDiscThrow(FVector Direction, float Power);

	UFUNCTION(BlueprintCallable)
	void ApplyCosmeticLoadout(const FString& Loadout);

protected:
	void OnMoveInput(const FInputActionValue& Value);
	void OnTurnInput(const FInputActionValue& Value);
	void OnGripLeft(const FInputActionValue& Value);
	void OnGripRight(const FInputActionValue& Value);
	void OnTriggerLeft(const FInputActionValue& Value);
	void OnTriggerRight(const FInputActionValue& Value);
	void OnBoostStart(const FInputActionValue& Value);
	void OnBoostEnd(const FInputActionValue& Value);

	void UpdateBoost(float DeltaTime);
	void TryGrabDisc(EHandSide Hand);
	void PerformThrow(EHandSide Hand);
	FVector CalculateThrowVelocity(EHandSide Hand) const;

	TArray<FVector> LeftHandPositionHistory;
	TArray<FVector> RightHandPositionHistory;
};
