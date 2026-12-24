import Image from "next/image";

export function Wordmark() {
  return <span className="tripzWordmark">Trip<span>Z</span></span>;
}

export default function Brand() {
  return (
    <span className="brand">
      <Image src="/icon.svg" width={37} height={37} alt="" />
      <Wordmark />
    </span>
  );
}
