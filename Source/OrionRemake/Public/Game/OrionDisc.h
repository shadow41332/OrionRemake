#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "OrionDisc.generated.h"

class USphereComponent;
class UStaticMeshComponent;
class UProjectileMovementComponent;
class UNiagaraComponent;

UCLASS()
class ORIONREMAKE_API AOrionDisc : public AActor
{
	GENERATED_BODY()

public:
	AOrionDisc();

	virtual void BeginPlay() override;
	virtual void Tick(float DeltaTime) override;
	virtual void GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const override;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	USphereComponent* CollisionSphere;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UStaticMeshComponent* DiscMesh;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UProjectileMovementComponent* ProjectileMovement;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly)
	UNiagaraComponent* TrailEffect;

	UPROPERTY(BlueprintReadOnly, Replicated)
	bool bIsHeld;

	UPROPERTY(BlueprintReadOnly, Replicated)
	int32 LastThrowerTeam;

	UPROPERTY(BlueprintReadOnly, Replicated)
	AActor* HoldingPlayer;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite)
	float DiscGravityScale = 0.3f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite)
	float MaxDiscSpeed = 4000.0f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite)
	float DiscBounceMultiplier = 0.8f;

	UPROPERTY(EditDefaultsOnly, BlueprintReadWrite)
	float CurveStrength = 200.0f;

	UPROPERTY(BlueprintReadOnly, Replicated)
	FVector DiscVelocity;

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerLaunch(FVector Direction, float Power, int32 TeamIdx);

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerAttachToPlayer(AActor* Player);

	UFUNCTION(BlueprintCallable, Server, Reliable)
	void ServerDetach();

	UFUNCTION(BlueprintCallable)
	void ResetToCenter(FVector CenterPos);

	UFUNCTION(NetMulticast, Unreliable)
	void MulticastOnBounce(FVector HitLocation, FVector HitNormal);

	UFUNCTION(NetMulticast, Reliable)
	void MulticastOnCaught(AActor* Catcher);

protected:
	UFUNCTION()
	void OnDiscHit(UPrimitiveComponent* HitComp, AActor* OtherActor,
		UPrimitiveComponent* OtherComp, FVector NormalImpulse, const FHitResult& Hit);

	UFUNCTION()
	void OnDiscOverlap(UPrimitiveComponent* OverlappedComp, AActor* OtherActor,
		UPrimitiveComponent* OtherComp, int32 OtherBodyIndex,
		bool bFromSweep, const FHitResult& SweepResult);

	void CheckGoalZone(const FVector& Location);
	float TimeSinceThrow;
};
